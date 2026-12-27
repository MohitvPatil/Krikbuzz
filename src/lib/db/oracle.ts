import path from "node:path";
import oracledb from "oracledb";
import { loadEnvFiles } from "@/lib/env";

loadEnvFiles();

// Return rows as JS objects and fetch CLOBs directly as strings
oracledb.outFormat = oracledb.OUT_FORMAT_OBJECT;
oracledb.fetchAsString = [oracledb.CLOB];

const globalForOracle = globalThis as unknown as {
  __krikbuzzOraclePool?: oracledb.Pool;
  __krikbuzzOraclePoolPromise?: Promise<oracledb.Pool>;
};

export function isOracleConfigured(): boolean {
  return Boolean(
    process.env.ORACLE_USER?.trim() &&
      process.env.ORACLE_PASSWORD?.trim() &&
      process.env.ORACLE_CONNECT_STRING?.trim()
  );
}

function sanitizeConnectString(raw: string): string {
  // OCI Console defaults to retry_count=20,retry_delay=3, which stalls oracledb's
  // serial background pool thread for up to 60s and triggers NJS-040 queue timeouts.
  return raw
    .replace(/\(retry_count\s*=\s*\d+\)/gi, (m) => {
      const n = Number(m.match(/\d+/)?.[0] ?? 2);
      return `(retry_count=${Math.min(n, 2)})`;
    })
    .replace(/\(retry_delay\s*=\s*\d+\)/gi, (m) => {
      const n = Number(m.match(/\d+/)?.[0] ?? 1);
      return `(retry_delay=${Math.min(n, 1)})`;
    });
}

function buildPoolConfig(): oracledb.PoolAttributes {
  const user = process.env.ORACLE_USER?.trim();
  const password = process.env.ORACLE_PASSWORD?.trim();
  const rawConnectString = process.env.ORACLE_CONNECT_STRING?.trim();

  if (!user || !password || !rawConnectString) {
    throw new Error(
      "Oracle DB is not configured. Set ORACLE_USER, ORACLE_PASSWORD, and ORACLE_CONNECT_STRING in .env"
    );
  }

  const connectString = sanitizeConnectString(rawConnectString);
  const isServerless = Boolean(process.env.VERCEL);
  const config: oracledb.PoolAttributes = {
    user,
    password,
    connectString,
    poolMin: Number(process.env.ORACLE_POOL_MIN || 0),
    poolMax: Number(process.env.ORACLE_POOL_MAX || (isServerless ? 1 : 2)),
    poolIncrement: 1,
    poolTimeout: isServerless ? 15 : 60,
    poolPingInterval: isServerless ? -1 : 15,
    poolPingTimeout: 3000,
    queueTimeout: Number(process.env.ORACLE_QUEUE_TIMEOUT || 12000),
    connectTimeout: 10,
    transportConnectTimeout: 8,
  };

  const walletDir = process.env.ORACLE_WALLET_DIR?.trim();
  if (walletDir) {
    const resolvedWallet = path.resolve(process.cwd(), walletDir);
    config.configDir = resolvedWallet;
    config.walletLocation = resolvedWallet;
    if (process.env.ORACLE_WALLET_PASSWORD?.trim()) {
      config.walletPassword = process.env.ORACLE_WALLET_PASSWORD.trim();
    }
  }

  return config;
}

async function resetOraclePool(pool?: oracledb.Pool): Promise<void> {
  if (!pool || globalForOracle.__krikbuzzOraclePool === pool) {
    globalForOracle.__krikbuzzOraclePool = undefined;
    globalForOracle.__krikbuzzOraclePoolPromise = undefined;
  }
  if (pool) {
    await pool.close(0).catch(() => {});
  }
}

export async function getOraclePool(): Promise<oracledb.Pool> {
  if (globalForOracle.__krikbuzzOraclePool) {
    return globalForOracle.__krikbuzzOraclePool;
  }
  if (!globalForOracle.__krikbuzzOraclePoolPromise) {
    globalForOracle.__krikbuzzOraclePoolPromise = oracledb
      .createPool(buildPoolConfig())
      .then((pool) => {
        globalForOracle.__krikbuzzOraclePool = pool;
        return pool;
      })
      .catch((err) => {
        globalForOracle.__krikbuzzOraclePoolPromise = undefined;
        throw err;
      });
  }
  return globalForOracle.__krikbuzzOraclePoolPromise;
}

const TRANSIENT_CODES = new Set([
  "NJS-003",
  "NJS-064",
  "NJS-065",
  "NJS-500",
  "NJS-501",
  "NJS-503",
  "NJS-506",
  "NJS-521",
  "DPI-1010",
  "DPI-1080",
]);

function isTransientOracleError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: string; errorNum?: number; isRecoverable?: boolean };
  if (e.isRecoverable === true) return true;
  if (e.code && TRANSIENT_CODES.has(e.code)) return true;
  return (
    e.errorNum === 3113 ||
    e.errorNum === 3114 ||
    e.errorNum === 3135 ||
    e.errorNum === 12541 ||
    e.errorNum === 12570
  );
}

export async function withOracleConnection<T>(
  fn: (conn: oracledb.Connection) => Promise<T>
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    const pool = await getOraclePool();
    let conn: oracledb.Connection | null = null;
    try {
      conn = await pool.getConnection();
      return await fn(conn);
    } catch (err: unknown) {
      lastError = err;
      if (attempt < 2 && isTransientOracleError(err)) {
        await conn?.close().catch(() => {});
        conn = null;
        await resetOraclePool(pool);
        await new Promise((r) => setTimeout(r, 150 * (attempt + 1)));
        continue;
      }
      throw err;
    } finally {
      if (conn) {
        await conn.close().catch(() => {});
      }
    }
  }
  throw lastError;
}

export async function queryRows<T = Record<string, unknown>>(
  sql: string,
  binds: oracledb.BindParameters = {}
): Promise<T[]> {
  return withOracleConnection(async (conn) => {
    const result = await conn.execute<T>(sql, binds, {
      outFormat: oracledb.OUT_FORMAT_OBJECT,
    });
    return (result.rows ?? []) as T[];
  });
}

export async function executeSql(
  sql: string,
  binds: oracledb.BindParameters = {},
  autoCommit = true
): Promise<oracledb.Result<unknown>> {
  return withOracleConnection(async (conn) => {
    return conn.execute(sql, binds, { autoCommit });
  });
}

export async function closeOraclePool(): Promise<void> {
  if (globalForOracle.__krikbuzzOraclePool) {
    await globalForOracle.__krikbuzzOraclePool.close(2);
    globalForOracle.__krikbuzzOraclePool = undefined;
    globalForOracle.__krikbuzzOraclePoolPromise = undefined;
  }
}
