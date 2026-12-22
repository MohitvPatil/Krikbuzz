import { NextResponse } from "next/server";
import { computeScorecard } from "@/lib/cricket/engine";
import { getRepository } from "@/lib/db";

export async function GET() {
  try {
    const repo = getRepository();
    const matches = await repo.listMatches();

    const enriched = await Promise.all(
      matches.map(async (match) => {
        const balls = await repo.getCycleBalls(match.id, match.currentCycle);
        const scorecard = computeScorecard(match, balls);
        return {
          ...match,
          scorecard,
        };
      })
    );

    return NextResponse.json({ matches: enriched }, { status: 200 });
  } catch (err) {
    console.error("GET /api/matches error:", err);
    return NextResponse.json(
      { error: "Failed to load matches" },
      { status: 500 }
    );
  }
}
