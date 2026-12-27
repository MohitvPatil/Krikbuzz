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

function buildPoolConfig(): oracledb.PoolAttributes {
  const user = process.env.ORACLE_USER?.trim();
  const password = process.env.ORACLE_PASSWORD?.trim();
  const connectString = process.env.ORACLE_CONNECT_STRING?.trim();

  if (!user || !password || !connectString) {
    throw new Error(
      "Oracle DB is not configured. Set ORACLE_USER, ORACLE_PASSWORD, and ORACLE_CONNECT_STRING in .env"
    );
  }

  const config: oracledb.PoolAttributes = {
    user,
    password,
    connectString,
    poolMin: Number(process.env.ORACLE_POOL_MIN || 0),
    poolMax: Number(process.env.ORACLE_POOL_MAX || 8),
    poolIncrement: 1,
    poolTimeout: 30,
    poolPingInterval: 10,
    poolPingTimeout: 3000,
    queueTimeout: 15000,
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
  globalForOracle.__krikbuzzOraclePool = undefined;
  globalForOracle.__krikbuzzOraclePoolPromise = undefined;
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

export async function withOracleConnection<T>(
  fn: (conn: oracledb.Connection) => Promise<T>
): Promise<T> {
  const pool = await getOraclePool();
  let conn: oracledb.Connection;
  try {
    conn = await pool.getConnection();
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "NJS-040" || code === "NJS-064" || code === "NJS-065") {
      void resetOraclePool(pool);
    }
    throw err;
  }
  try {
    return await fn(conn);
  } finally {
    await conn.close().catch(() => {});
  }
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
