import { MatchCentre } from "@/components/MatchCentre";

export default async function MatchDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <MatchCentre matchId={id} />;
}
