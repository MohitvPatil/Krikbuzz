import fs from "node:fs";
import path from "node:path";
import type { MatchFormat } from "./types";

export interface TeamLineup {
  batters: string[];
  bowlers: string[];
}

type TeamEntry = TeamLineup | Partial<Record<MatchFormat, TeamLineup>>;

const globalForTeams = globalThis as unknown as {
  __krikbuzzTeamsCache?: Record<string, TeamEntry>;
};

function loadTeams(): Record<string, TeamEntry> {
  if (globalForTeams.__krikbuzzTeamsCache) {
    return globalForTeams.__krikbuzzTeamsCache;
  }

  const dataDir = path.resolve(
    process.cwd(),
    process.env.DATA_DIR?.trim() || "data"
  );
  const teamsPath = path.join(dataDir, "teams.json");
  try {
    if (fs.existsSync(teamsPath)) {
      const parsed = JSON.parse(
        fs.readFileSync(teamsPath, "utf8")
      ) as Record<string, TeamEntry>;
      globalForTeams.__krikbuzzTeamsCache = parsed;
      return parsed;
    }
  } catch {
    // fall through to generic lineup
  }

  return {};
}

export function getTeamLineup(
  teamName: string,
  format: MatchFormat = "T20"
): TeamLineup {
  const teams = loadTeams();
  const entry = teams[teamName];

  if (entry) {
    if ("batters" in entry && entry.batters?.length && entry.bowlers?.length) {
      return entry;
    }
    const formatEntry = (entry as Partial<Record<MatchFormat, TeamLineup>>)[
      format
    ];
    if (formatEntry?.batters?.length && formatEntry?.bowlers?.length) {
      return formatEntry;
    }
    const fallbackFormat =
      (entry as Partial<Record<MatchFormat, TeamLineup>>).T20 ||
      (entry as Partial<Record<MatchFormat, TeamLineup>>).ODI ||
      (entry as Partial<Record<MatchFormat, TeamLineup>>).TEST;
    if (fallbackFormat?.batters?.length && fallbackFormat?.bowlers?.length) {
      return fallbackFormat;
    }
  }

  return {
    batters: Array.from({ length: 11 }, (_, i) => `${teamName} Batter ${i + 1}`),
    bowlers: Array.from({ length: 5 }, (_, i) => `${teamName} Bowler ${i + 1}`),
  };
}
