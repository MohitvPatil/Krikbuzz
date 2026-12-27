import { MatchCentre } from "@/components/MatchCentre";
import { computeScorecard } from "@/lib/cricket/engine";
import { getRepository } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const repo = getRepository();
  const [rawMatches, ballsByMatch] = await Promise.all([
    repo.listMatches(),
    repo.getAllCurrentCycleBalls(),
  ]);
  const matches = rawMatches.map((m) => ({
    ...m,
    scorecard: computeScorecard(m, ballsByMatch.get(m.id) ?? []),
  }));
  const baseMatch = matches.find((m) => m.id === id) ?? null;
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
      key={id}
      matchId={id}
      initialMatch={initialMatch}
      initialMatches={matches}
      initialBalls={initialBalls}
      initialSummaries={initialSummaries}
      initialChat={initialChat}
      initialLeaderboard={initialLeaderboard}
    />
  );
}
