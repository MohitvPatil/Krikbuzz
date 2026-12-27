import { MatchCentre } from "@/components/MatchCentre";
import { computeScorecard } from "@/lib/cricket/engine";
import { getRepository } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const repo = getRepository();
  const [rawMatches, ballsByMatch] = await Promise.all([
    repo.listMatches(),
    repo.getAllCurrentCycleBalls(),
  ]);
  const matches = rawMatches.map((m) => ({
    ...m,
    scorecard: computeScorecard(m, ballsByMatch.get(m.id) ?? []),
  }));
  const baseMatch = matches.find((m) => m.id === "demo") ?? null;
  const initialBalls = baseMatch ? (ballsByMatch.get(baseMatch.id) ?? []) : [];

  const [initialSummaries, initialChat, initialLeaderboard] = baseMatch
    ? await Promise.all([
        repo.getInningsSummaries(baseMatch.id, baseMatch.currentCycle),
        repo.getRecentChatMessages(baseMatch.id, 50),
        repo.getLeaderboard(baseMatch.id),
      ])
    : [[], [], []];

  const initialMatch = baseMatch;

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
