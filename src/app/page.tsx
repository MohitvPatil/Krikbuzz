import { MatchCentre } from "@/components/MatchCentre";
import { getRepository } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const matches = await getRepository().listMatches();
  const initialMatch = matches.find((m) => m.id === "demo") ?? null;

  return (
    <MatchCentre
      key="demo"
      matchId="demo"
      initialMatch={initialMatch}
      initialMatches={matches}
    />
  );
}
