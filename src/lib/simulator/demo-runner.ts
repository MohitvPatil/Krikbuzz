import { getRepository } from "@/lib/db";
import { deliverBall } from "./deliver";

const globalForSim = globalThis as unknown as {
  __krikbuzzDemoTimer?: NodeJS.Timeout;
  __krikbuzzDemoRunning?: boolean;
};

export function startDemoSimulator(): void {
  if (globalForSim.__krikbuzzDemoTimer) return;
  if (process.env.ENABLE_DEMO_SIMULATOR === "false") {
    console.log(
      "[Live Match Feed] Auto-feed disabled via ENABLE_DEMO_SIMULATOR=false"
    );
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
      const matches = await getRepository().listMatches();
      const liveMatches = matches.filter((m) => m.status === "live");
      await Promise.all(liveMatches.map((m) => deliverBall(m.id)));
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
