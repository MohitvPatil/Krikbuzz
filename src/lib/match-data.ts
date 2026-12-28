import { computeScorecard } from "@/lib/cricket/engine";
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchInfo,
} from "@/lib/cricket/types";
import { getRepository } from "@/lib/db";

export function enrichMatchesWithScorecards(
  matches: MatchInfo[],
  ballsByMatch: Map<string, BallEvent[]>
): MatchInfo[] {
  return matches.map((match) => ({
    ...match,
    scorecard: computeScorecard(match, ballsByMatch.get(match.id) ?? []),
  }));
}

export async function loadMatchPageData(matchId: string): Promise<{
  matches: MatchInfo[];
  initialMatch: MatchInfo | null;
  initialBalls: BallEvent[];
  initialSummaries: InningsSummary[];
  initialChat: ChatMessage[];
  initialLeaderboard: LeaderboardEntry[];
}> {
  const repo = getRepository();
  const [rawMatches, ballsByMatch] = await Promise.all([
    repo.listMatches(),
    repo.getAllCurrentCycleBalls(),
  ]);

  const matches = enrichMatchesWithScorecards(rawMatches, ballsByMatch);
  const initialMatch = matches.find((m) => m.id === matchId) ?? null;
  const initialBalls = initialMatch
    ? (ballsByMatch.get(initialMatch.id) ?? [])
    : [];

  const [initialSummaries, initialChat, initialLeaderboard] = initialMatch
    ? await Promise.all([
        repo.getInningsSummaries(initialMatch.id, initialMatch.currentCycle),
        repo.getRecentChatMessages(initialMatch.id, 50),
        repo.getLeaderboard(initialMatch.id),
      ])
    : [[], [], []];

  return {
    matches,
    initialMatch,
    initialBalls,
    initialSummaries,
    initialChat,
    initialLeaderboard,
  };
}
