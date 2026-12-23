import { MatchCentre } from "@/components/MatchCentre";
import { getRepository } from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const matches = await getRepository().listMatches();
  const initialMatch = matches.find((m) => m.id === id) ?? null;

  return (
    <MatchCentre
      key={id}
      matchId={id}
      initialMatch={initialMatch}
      initialMatches={matches}
    />
  );
}
