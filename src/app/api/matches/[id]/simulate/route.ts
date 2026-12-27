import { after, NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { deliverBall } from "@/lib/simulator/deliver";
import { ensurePostBallHooksRegistered } from "@/lib/simulator/register-hooks";

const simulateSchema = z
  .object({
    runsBat: z.number().int().min(0).max(6).optional(),
    runs: z.number().int().min(0).max(6).optional(),
    extrasType: z
      .enum(["none", "wide", "noball", "bye", "legbye"])
      .optional(),
    extrasRuns: z.number().int().min(0).max(7).optional(),
    isWicket: z.boolean().optional(),
    wicket: z.boolean().optional(),
    wicketType: z.string().max(40).optional(),
    count: z.number().int().min(1).max(30).optional(),
  })
  .optional();

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  ensurePostBallHooksRegistered();
  const auth = await requireAuth(req, { role: "admin" });
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parsed = simulateSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid simulation payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const data = parsed.data || {};
    const count = data.count ?? 1;
    const delivered = [];
    const backgroundTasks: Array<Promise<unknown>> = [];
    let latestScorecard = null;

    for (let i = 0; i < count; i++) {
      const result = await deliverBall(id, {
        runsBat: data.runsBat ?? data.runs,
        extrasType: data.extrasType,
        extrasRuns: data.extrasRuns,
        isWicket: data.isWicket ?? data.wicket,
        wicketType: data.wicketType,
      });
      delivered.push(result.ball);
      latestScorecard = result.scorecard;
      backgroundTasks.push(...result.backgroundTasks);
    }

    if (backgroundTasks.length > 0) {
      try {
        after(async () => {
          await Promise.allSettled(backgroundTasks);
        });
      } catch {
        void Promise.allSettled(backgroundTasks);
      }
    }

    return NextResponse.json(
      {
        ball: delivered[delivered.length - 1],
        balls: delivered,
        scorecard: latestScorecard,
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("POST /api/matches/[id]/simulate error:", err);
    return NextResponse.json(
      { error: "Simulation failed" },
      { status: 500 }
    );
  }
}
