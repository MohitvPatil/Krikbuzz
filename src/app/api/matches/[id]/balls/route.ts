import { NextResponse } from "next/server";
import { getRepository } from "@/lib/db";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const url = new URL(req.url);
    const sinceParam = url.searchParams.get("since");
    const since =
      sinceParam !== null && sinceParam.trim() !== ""
        ? Number(sinceParam)
        : 0;

    if (!Number.isFinite(since) || since < 0) {
      return NextResponse.json(
        { error: "Invalid 'since' query parameter" },
        { status: 400 }
      );
    }

    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }

    const balls = (await repo.getBallsSince(id, Math.floor(since))).filter(
      (b) => b.cycleId === match.currentCycle
    );
    return NextResponse.json({ balls }, { status: 200 });
  } catch (err) {
    console.error("GET /api/matches/[id]/balls error:", err);
    return NextResponse.json(
      { error: "Failed to load balls" },
      { status: 500 }
    );
  }
}
