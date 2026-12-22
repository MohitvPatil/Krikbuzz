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
    process.env.ORACLE_USER &&
      process.env.ORACLE_PASSWORD &&
      process.env.ORACLE_CONNECT_STRING
  );
}

function buildPoolConfig(): oracledb.PoolAttributes {
  const user = process.env.ORACLE_USER;
  const password = process.env.ORACLE_PASSWORD;
  const connectString = process.env.ORACLE_CONNECT_STRING;

  if (!user || !password || !connectString) {
    throw new Error(
      "Oracle DB is not configured. Set ORACLE_USER, ORACLE_PASSWORD, and ORACLE_CONNECT_STRING in .env"
    );
  }

  const config: oracledb.PoolAttributes = {
    user,
    password,
    connectString,
    poolMin: Number(process.env.ORACLE_POOL_MIN || 1),
    poolMax: Number(process.env.ORACLE_POOL_MAX || 10),
    poolIncrement: 1,
    poolTimeout: 60,
  };

  const walletDir = process.env.ORACLE_WALLET_DIR?.trim();
  if (walletDir) {
    const resolvedWallet = path.resolve(process.cwd(), walletDir);
    config.configDir = resolvedWallet;
    config.walletLocation = resolvedWallet;
    if (process.env.ORACLE_WALLET_PASSWORD) {
      config.walletPassword = process.env.ORACLE_WALLET_PASSWORD;
    }
  }

  return config;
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
  const conn = await pool.getConnection();
  try {
    return await fn(conn);
  } finally {
    await conn.close();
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
