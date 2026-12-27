import { afterEach, describe, expect, it } from "vitest";
import { POST as postLiveTick } from "@/app/api/live/tick/route";
import { getRepository } from "@/lib/db";

afterEach(() => {
  const g = globalThis as unknown as {
    __krikbuzzServerlessTickInFlight?: unknown;
    __krikbuzzLastServerlessTickAt?: number;
  };
  g.__krikbuzzServerlessTickInFlight = undefined;
  g.__krikbuzzLastServerlessTickAt = undefined;
  delete process.env.ENABLE_DEMO_SIMULATOR;
});

describe("Serverless live tick route", () => {
  it("delivers one ball per live match and throttles immediate repeat ticks", async () => {
    process.env.DB_MODE = "memory";
    process.env.ENABLE_DEMO_SIMULATOR = "true";

    const repo = getRepository();
    await repo.ensureInitialized();

    const firstRes = await postLiveTick();
    expect(firstRes.status).toBe(200);
    const firstJson = (await firstRes.json()) as {
      ticked: boolean;
      deliveredCount: number;
    };
    expect(firstJson.ticked).toBe(true);
    expect(firstJson.deliveredCount).toBeGreaterThanOrEqual(1);

    const secondRes = await postLiveTick();
    expect(secondRes.status).toBe(200);
    const secondJson = (await secondRes.json()) as {
      ticked: boolean;
      deliveredCount: number;
    };
    expect(secondJson.ticked).toBe(false);
    expect(secondJson.deliveredCount).toBe(0);
  });
});

