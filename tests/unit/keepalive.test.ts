import { afterEach, describe, expect, it } from "vitest";
import { GET as getKeepalive } from "@/app/api/cron/keepalive/route";

afterEach(() => {
  delete process.env.CRON_SECRET;
});

describe("Database keepalive cron route", () => {
  it("returns ok in memory mode when CRON_SECRET is unset", async () => {
    process.env.DB_MODE = "memory";
    const res = await getKeepalive(new Request("http://localhost/api/cron/keepalive"));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; mode: string; timestamp: string };
    expect(body.ok).toBe(true);
    expect(body.mode).toBe("memory");
    expect(typeof body.timestamp).toBe("string");
  });

  it("enforces CRON_SECRET Bearer auth when configured", async () => {
    process.env.DB_MODE = "memory";
    process.env.CRON_SECRET = "super-secret-cron-token";

    const unauth = await getKeepalive(new Request("http://localhost/api/cron/keepalive"));
    expect(unauth.status).toBe(401);

    const valid = await getKeepalive(
      new Request("http://localhost/api/cron/keepalive", {
        headers: { Authorization: "Bearer super-secret-cron-token" },
      })
    );
    expect(valid.status).toBe(200);
  });
});
