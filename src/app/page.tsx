import { MatchCentre } from "@/components/MatchCentre";
import { loadMatchPageData } from "@/lib/match-data";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const data = await loadMatchPageData("demo");

  return (
    <MatchCentre
      key="demo"
      matchId="demo"
      initialMatch={data.initialMatch}
      initialMatches={data.matches}
      initialBalls={data.initialBalls}
      initialSummaries={data.initialSummaries}
      initialChat={data.initialChat}
      initialLeaderboard={data.initialLeaderboard}
    />
  );
}
