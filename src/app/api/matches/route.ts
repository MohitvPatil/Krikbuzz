import { NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { enrichMatchesWithScorecards } from "@/lib/match-data";

export async function GET() {
  try {
    const repo = getRepository();
    const [matches, ballsByMatch] = await Promise.all([
      repo.listMatches(),
      repo.getAllCurrentCycleBalls(),
    ]);

    return NextResponse.json(
      { matches: enrichMatchesWithScorecards(matches, ballsByMatch) },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET /api/matches error:", err);
    return NextResponse.json(
      { error: "Failed to load matches" },
      { status: 500 }
    );
  }
}
