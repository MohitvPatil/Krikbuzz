import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUserFromRequest, requireAuth } from "@/lib/auth";
import { computeScorecard } from "@/lib/cricket/engine";
import { getRepository } from "@/lib/db";

const predictionSchema = z.object({
  innings: z.number().int().min(1).max(4),
  over: z.number().int().min(1).max(100),
  bucket: z.enum(["0-5", "6-10", "11+"]),
});

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }

    const user = await getAuthUserFromRequest(req);
    const predictions = user
      ? await repo.getUserPredictions(id, match.currentCycle, user.id)
      : [];

    return NextResponse.json(
      { predictions, cycleId: match.currentCycle },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET /api/matches/[id]/predictions error:", err);
    return NextResponse.json(
      { error: "Failed to fetch predictions" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    const parsed = predictionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid prediction payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const { innings, over, bucket } = parsed.data;
    const inningsLimit = match.inningsLimit ?? (match.format === "TEST" ? 4 : 2);
    if (innings > inningsLimit) {
      return NextResponse.json(
        { error: `Innings must be between 1 and ${inningsLimit}` },
        { status: 400 }
      );
    }
    if (over > match.oversLimit) {
      return NextResponse.json(
        { error: `Over must be between 1 and ${match.oversLimit}` },
        { status: 400 }
      );
    }

    const cycleBalls = await repo.getCycleBalls(id, match.currentCycle);
    const scorecard = computeScorecard(match, cycleBalls);

    if (scorecard.resultText) {
      return NextResponse.json(
        { error: "Predictions are closed because this match has finished" },
        { status: 409 }
      );
    }

    if (innings < scorecard.currentInnings) {
      return NextResponse.json(
        { error: "Predictions are locked for completed innings" },
        { status: 409 }
      );
    }

    const overStarted = cycleBalls.some(
      (b) => b.innings === innings && b.over === over
    );
    if (overStarted) {
      return NextResponse.json(
        { error: "Predictions are locked once the over has started" },
        { status: 409 }
      );
    }

    const prediction = await repo.createPrediction({
      id: crypto.randomUUID(),
      matchId: id,
      cycleId: match.currentCycle,
      userId: auth.user.id,
      innings,
      over,
      bucket,
    });

    return NextResponse.json({ prediction }, { status: 201 });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "DUPLICATE_PREDICTION") {
      return NextResponse.json(
        { error: "You have already submitted a prediction for this over" },
        { status: 409 }
      );
    }
    console.error("POST /api/matches/[id]/predictions error:", err);
    return NextResponse.json(
      { error: "Failed to save prediction" },
      { status: 500 }
    );
  }
}
