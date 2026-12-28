import { NextResponse } from "next/server";
import { z } from "zod";
import { answerMatchQuestion } from "@/lib/ai/ask";
import { getRepository } from "@/lib/db";
import {
  checkSlidingWindowRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

const askSchema = z.object({
  question: z.string().trim().min(1).max(500),
});

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const rate = checkSlidingWindowRateLimit(
    `ask:${getClientIp(req)}`,
    20,
    60_000
  );
  if (!rate.allowed) {
    return rateLimitResponse(
      "Too many questions. Please wait a moment.",
      rate.retryAfterSeconds
    );
  }

  try {
    const { id } = await context.params;
    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    const parsed = askSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Question is required" },
        { status: 400 }
      );
    }

    const cycleBalls = await repo.getCycleBalls(id, match.currentCycle);
    const answer = await answerMatchQuestion(
      parsed.data.question,
      match,
      cycleBalls
    );

    return NextResponse.json({ answer }, { status: 200 });
  } catch (err) {
    console.error("POST /api/matches/[id]/ask error:", err);
    return NextResponse.json(
      { error: "Failed to answer question" },
      { status: 500 }
    );
  }
}
