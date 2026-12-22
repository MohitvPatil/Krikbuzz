import { loadEnvFiles } from "@/lib/env";
import { FileRepository } from "./file-repo";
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
  } else if (mode === "oracle" || (mode !== "file" && isOracleConfigured())) {
    globalForRepo.__krikbuzzRepo = new OracleRepository();
    globalForRepo.__krikbuzzRepoMode = "oracle";
  } else {
    globalForRepo.__krikbuzzRepo = new FileRepository();
    globalForRepo.__krikbuzzRepoMode = "file";
    console.log("[Krikbuzz DB] Using local /data JSON file store.");
  }

  return globalForRepo.__krikbuzzRepo;
}

export function getRepositoryMode(): string {
  getRepository();
  return globalForRepo.__krikbuzzRepoMode || "file";
}
