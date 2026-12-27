import { loadEnvFiles } from "@/lib/env";
import { MemoryRepository } from "./memory-repo";
import { isOracleConfigured } from "./oracle";
import { OracleRepository } from "./oracle-repo";
import type { MatchRepository } from "./repository";

loadEnvFiles();

const globalForRepo = globalThis as unknown as {
  __krikbuzzRepo?: MatchRepository;
  __krikbuzzRepoMode?: string;
};

export function getRepository(): MatchRepository {
  if (globalForRepo.__krikbuzzRepo) {
    return globalForRepo.__krikbuzzRepo;
  }

  const mode = process.env.DB_MODE?.trim().toLowerCase();

  if (mode === "memory") {
    globalForRepo.__krikbuzzRepo = new MemoryRepository();
    globalForRepo.__krikbuzzRepoMode = "memory";
  } else if (isOracleConfigured()) {
    globalForRepo.__krikbuzzRepo = new OracleRepository();
    globalForRepo.__krikbuzzRepoMode = "oracle";
  } else if (mode === "oracle") {
    throw new Error(
      "DB_MODE=oracle is set, but ORACLE_USER, ORACLE_PASSWORD, or ORACLE_CONNECT_STRING is missing."
    );
  } else {
    globalForRepo.__krikbuzzRepo = new MemoryRepository();
    globalForRepo.__krikbuzzRepoMode = "memory";
  }

  return globalForRepo.__krikbuzzRepo;
}

export function getRepositoryMode(): string {
  getRepository();
  return globalForRepo.__krikbuzzRepoMode || "memory";
}
