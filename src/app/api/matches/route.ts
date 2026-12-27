import { NextResponse } from "next/server";
import { computeScorecard } from "@/lib/cricket/engine";
import { getRepository } from "@/lib/db";

export async function GET() {
  try {
    const repo = getRepository();
    const [matches, ballsByMatch] = await Promise.all([
      repo.listMatches(),
      repo.getAllCurrentCycleBalls(),
    ]);

    const enriched = matches.map((match) => {
      const balls = ballsByMatch.get(match.id) ?? [];
      const scorecard = computeScorecard(match, balls);
      return {
        ...match,
        scorecard,
      };
    });

    return NextResponse.json({ matches: enriched }, { status: 200 });
  } catch (err) {
    console.error("GET /api/matches error:", err);
    return NextResponse.json(
      { error: "Failed to load matches" },
      { status: 500 }
    );
  }
}
