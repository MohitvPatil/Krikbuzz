import { MatchCentre } from "@/components/MatchCentre";
import { computeScorecard } from "@/lib/cricket/engine";
import { getRepository } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const repo = getRepository();
  const matches = await repo.listMatches();
  const baseMatch = matches.find((m) => m.id === "demo") ?? null;

  const [initialBalls, initialSummaries, initialChat, initialLeaderboard] =
    baseMatch
      ? await Promise.all([
          repo.getCycleBalls(baseMatch.id, baseMatch.currentCycle),
          repo.getInningsSummaries(baseMatch.id, baseMatch.currentCycle),
          repo.getRecentChatMessages(baseMatch.id, 50),
          repo.getLeaderboard(baseMatch.id),
        ])
      : [[], [], [], []];

  const initialMatch = baseMatch
    ? { ...baseMatch, scorecard: computeScorecard(baseMatch, initialBalls) }
    : null;

  return (
    <MatchCentre
      key="demo"
      matchId="demo"
      initialMatch={initialMatch}
      initialMatches={matches}
      initialBalls={initialBalls}
      initialSummaries={initialSummaries}
      initialChat={initialChat}
      initialLeaderboard={initialLeaderboard}
    />
  );
}
