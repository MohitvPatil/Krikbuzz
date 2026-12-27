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
  const matches = await repo.listMatches();
  const baseMatch = matches.find((m) => m.id === id) ?? null;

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
