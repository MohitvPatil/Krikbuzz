import { MatchCentre } from "@/components/MatchCentre";
import { computeScorecard } from "@/lib/cricket/engine";
import { getRepository } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const repo = getRepository();
  const matches = await repo.listMatches();
  const baseMatch = matches.find((m) => m.id === "demo") ?? null;
  const initialBalls = baseMatch
    ? await repo.getCycleBalls(baseMatch.id, baseMatch.currentCycle)
    : [];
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
    />
  );
}
