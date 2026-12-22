import { NextResponse } from "next/server";
import { getRepository } from "@/lib/db";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }

    const leaderboard = await repo.getLeaderboard(id, match.currentCycle);
    return NextResponse.json(
      { matchId: id, cycleId: match.currentCycle, leaderboard },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET /api/matches/[id]/leaderboard error:", err);
    return NextResponse.json(
      { error: "Failed to load leaderboard" },
      { status: 500 }
    );
  }
}
