import { getRepository } from "@/lib/db";
import { getMatchPubSub } from "@/lib/ws/pubsub";
import { deliverBall } from "./deliver";

const globalForSim = globalThis as unknown as {
  __krikbuzzDemoTimer?: NodeJS.Timeout;
  __krikbuzzDemoRunning?: boolean;
};

async function acquireDistributedTickLock(intervalMs: number): Promise<boolean> {
  const redis = getMatchPubSub().getRedisClient();
  if (!redis) return true;
  const instanceId = process.env.INSTANCE_ID || String(process.pid);
  const lockTtl = Math.max(1000, intervalMs - 300);
  try {
    const ok = await redis.set(
      "krikbuzz:demo:tick-lock",
      instanceId,
      "PX",
      lockTtl,
      "NX"
    );
    return ok === "OK";
  } catch {
    return true;
  }
}

export function startDemoSimulator(): void {
  if (globalForSim.__krikbuzzDemoTimer) return;
  if (process.env.ENABLE_DEMO_SIMULATOR === "false") {
    console.log("[Live Match Feed] Auto-feed disabled via ENABLE_DEMO_SIMULATOR=false");
    return;
  }

  const intervalMs = Math.min(
    2800,
    Math.max(1000, Number(process.env.DEMO_BALL_INTERVAL_MS || 2500))
  );

  const tick = async () => {
    if (globalForSim.__krikbuzzDemoRunning) return;
    globalForSim.__krikbuzzDemoRunning = true;
    try {
      const hasLock = await acquireDistributedTickLock(intervalMs);
      if (hasLock) {
        const matches = await getRepository().listMatches();
        const liveMatches = matches.filter((m) => m.status === "live");
        await Promise.all(liveMatches.map((m) => deliverBall(m.id)));
      }
    } catch (err) {
      console.error("[Live Match Feed] Tick error:", err);
    } finally {
      globalForSim.__krikbuzzDemoRunning = false;
    }
  };

  setTimeout(() => {
    void tick();
  }, 800).unref();

  globalForSim.__krikbuzzDemoTimer = setInterval(() => {
    void tick();
  }, intervalMs);
  globalForSim.__krikbuzzDemoTimer.unref();

  console.log(
    `[Live Match Feed] Started (all live T20, ODI, and Test matches every ${intervalMs}ms)`
  );
}

export function stopDemoSimulator(): void {
  if (globalForSim.__krikbuzzDemoTimer) {
    clearInterval(globalForSim.__krikbuzzDemoTimer);
    globalForSim.__krikbuzzDemoTimer = undefined;
  }
}
