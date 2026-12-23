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
  const lockTtl = Math.max(1000, intervalMs - 500);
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
    console.log("[Demo Simulator] Disabled via ENABLE_DEMO_SIMULATOR=false");
    return;
  }

  const intervalMs = Math.max(
    1000,
    Number(process.env.DEMO_BALL_INTERVAL_MS || 25000)
  );

  const tick = async () => {
    if (globalForSim.__krikbuzzDemoRunning) return;
    globalForSim.__krikbuzzDemoRunning = true;
    try {
      const hasLock = await acquireDistributedTickLock(intervalMs);
      if (hasLock) {
        const matches = await getRepository().listMatches();
        for (const m of matches) {
          if (m.status === "live") {
            await deliverBall(m.id);
          }
        }
      }
    } catch (err) {
      console.error("[Demo Simulator] Tick error:", err);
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
    `[Demo Simulator] Started for live matches every ${intervalMs}ms`
  );
}

export function stopDemoSimulator(): void {
  if (globalForSim.__krikbuzzDemoTimer) {
    clearInterval(globalForSim.__krikbuzzDemoTimer);
    globalForSim.__krikbuzzDemoTimer = undefined;
  }
}
