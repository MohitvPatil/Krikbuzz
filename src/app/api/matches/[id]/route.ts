import { NextResponse } from "next/server";
import { computeScorecard } from "@/lib/cricket/engine";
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

    const [balls, summaries, chat] = await Promise.all([
      repo.getCycleBalls(match.id, match.currentCycle),
      repo.getInningsSummaries(match.id, match.currentCycle),
      repo.getRecentChatMessages(match.id, 50),
    ]);
    const scorecard = computeScorecard(match, balls);

    return NextResponse.json(
      {
        match: { ...match, scorecard },
        balls,
        summaries,
        chat,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET /api/matches/[id] error:", err);
    return NextResponse.json(
      { error: "Failed to load match" },
      { status: 500 }
    );
  }
}
