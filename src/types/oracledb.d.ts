declare module "oracledb" {
  export const OUT_FORMAT_OBJECT: number;
  export const CLOB: number;
  export const BIND_OUT: number;
  export const NUMBER: number;

  export let outFormat: number;
  export let fetchAsString: number[];

  export interface PoolAttributes {
    user: string;
    password: string;
    connectString: string;
    poolMin?: number;
    poolMax?: number;
    poolIncrement?: number;
    poolTimeout?: number;
    poolPingInterval?: number;
    poolPingTimeout?: number;
    queueTimeout?: number;
    connectTimeout?: number;
    transportConnectTimeout?: number;
    configDir?: string;
    walletLocation?: string;
    walletPassword?: string;
  }

  export type BindParameters =
    | Record<string, unknown>
    | unknown[];

  export interface ExecuteOptions {
    autoCommit?: boolean;
    outFormat?: number;
  }

  export interface Result<T = unknown> {
    rows?: T[];
    outBinds?: T;
    rowsAffected?: number;
  }

  export interface Connection {
    execute<T = Record<string, unknown>>(
      sql: string,
      bindParams?: BindParameters,
      options?: ExecuteOptions
    ): Promise<Result<T>>;
    commit(): Promise<void>;
    rollback(): Promise<void>;
    close(): Promise<void>;
  }

  export interface Pool {
    getConnection(): Promise<Connection>;
    close(drainTime?: number): Promise<void>;
  }

  export function createPool(poolAttrs: PoolAttributes): Promise<Pool>;
}
