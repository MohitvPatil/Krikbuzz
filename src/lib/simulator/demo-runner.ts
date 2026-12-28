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
      for (const m of liveMatches) {
        await deliverBall(m.id, undefined, m);
      }
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      if (code === "NJS-530") {
        console.warn(
          "[Live Match Feed] Network/DNS unavailable (NJS-530); skipping tick until connection returns."
        );
      } else {
        console.error("[Live Match Feed] Tick error:", err);
      }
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
