import { MatchCentre } from "@/components/MatchCentre";
import { loadMatchPageData } from "@/lib/match-data";

export const dynamic = "force-dynamic";

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await loadMatchPageData(id);

  return (
    <MatchCentre
      key={id}
      matchId={id}
      initialMatch={data.initialMatch}
      initialMatches={data.matches}
      initialBalls={data.initialBalls}
      initialSummaries={data.initialSummaries}
      initialChat={data.initialChat}
      initialLeaderboard={data.initialLeaderboard}
    />
  );
}
