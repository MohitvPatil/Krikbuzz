import { after, NextResponse } from "next/server";
import { getRepository } from "@/lib/db";
import { deliverBall } from "@/lib/simulator/deliver";
import { ensurePostBallHooksRegistered } from "@/lib/simulator/register-hooks";

export const dynamic = "force-dynamic";

const globalForTick = globalThis as unknown as {
  __krikbuzzServerlessTickInFlight?: Promise<{
    ticked: boolean;
    deliveredCount: number;
  }>;
  __krikbuzzLastServerlessTickAt?: number;
};

async function runThrottledTick(
  intervalMs: number
): Promise<{ ticked: boolean; deliveredCount: number }> {
  const now = Date.now();
  if (
    globalForTick.__krikbuzzLastServerlessTickAt &&
    now - globalForTick.__krikbuzzLastServerlessTickAt < intervalMs - 250
  ) {
    return { ticked: false, deliveredCount: 0 };
  }

  const repo = getRepository();
  const matches = await repo.listMatches();
  const liveMatches = matches.filter((m) => m.status === "live");
  if (liveMatches.length === 0) {
    return { ticked: false, deliveredCount: 0 };
  }

  const bgTasks: Array<Promise<unknown>> = [];
  let deliveredCount = 0;

  await Promise.all(
    liveMatches.map(async (m) => {
      if (m.lastSeq > 0) {
        const recent = await repo.getBallsSince(
          m.id,
          Math.max(0, m.lastSeq - 1)
        );
        const latest = recent[recent.length - 1];
        if (latest) {
          const ageMs = Date.now() - new Date(latest.createdAt).getTime();
          if (Number.isFinite(ageMs) && ageMs < intervalMs - 250) {
            return;
          }
        }
      }

      const res = await deliverBall(m.id);
      deliveredCount += 1;
      bgTasks.push(...res.backgroundTasks);
    })
  );

  globalForTick.__krikbuzzLastServerlessTickAt = Date.now();

  if (bgTasks.length > 0) {
    try {
      after(async () => {
        await Promise.allSettled(bgTasks);
      });
    } catch {
      void Promise.allSettled(bgTasks);
    }
  }

  return { ticked: deliveredCount > 0, deliveredCount };
}

export async function POST() {
  if (process.env.ENABLE_DEMO_SIMULATOR === "false") {
    return NextResponse.json(
      { ticked: false, deliveredCount: 0, reason: "disabled" },
      { status: 200 }
    );
  }

  ensurePostBallHooksRegistered();

  const intervalMs = Math.min(
    2800,
    Math.max(1000, Number(process.env.DEMO_BALL_INTERVAL_MS || 2500))
  );

  try {
    if (!globalForTick.__krikbuzzServerlessTickInFlight) {
      globalForTick.__krikbuzzServerlessTickInFlight = runThrottledTick(
        intervalMs
      ).finally(() => {
        globalForTick.__krikbuzzServerlessTickInFlight = undefined;
      });
    }

    const result = await globalForTick.__krikbuzzServerlessTickInFlight;
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    console.error("POST /api/live/tick error:", err);
    return NextResponse.json(
      { error: "Failed to advance live feed" },
      { status: 500 }
    );
  }
}
