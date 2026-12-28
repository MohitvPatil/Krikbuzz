import { spawn, type ChildProcess } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";

const TEST_PORT = 3199;
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const WS_BASE_URL = `ws://127.0.0.1:${TEST_PORT}/ws`;

let serverProc: ChildProcess;

async function waitForHealth(timeoutMs = 25000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/health`);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error("Server did not become healthy in time");
}

function connectWs(url: string): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    const timer = setTimeout(() => {
      ws.terminate();
      reject(new Error(`WS connect timeout: ${url}`));
    }, 5000);
    ws.once("open", () => {
      clearTimeout(timer);
      resolve(ws);
    });
    ws.once("error", (err) => {
      clearTimeout(timer);
      reject(err);
    });
  });
}

describe("Krikbuzz Live Contract & 50-Client Realtime Suite", () => {
  let fanToken = "";
  let adminToken = "";
  const testAdminEmail = "contract-admin@test.local";
  const testAdminPassword = `TestAdmin-${crypto.randomBytes(8).toString("hex")}`;
  const testJwtSecret = crypto.randomBytes(32).toString("hex");

  beforeAll(async () => {
    const tsxEntry = path.resolve(
      process.cwd(),
      "node_modules",
      "tsx",
      "dist",
      "cli.mjs"
    );
    const hasProdBuild = fs.existsSync(
      path.resolve(process.cwd(), ".next", "BUILD_ID")
    );
    const logs: string[] = [];
    serverProc = spawn(process.execPath, [tsxEntry, "server.ts"], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: hasProdBuild ? "production" : "development",
        PORT: String(TEST_PORT),
        HOST: "127.0.0.1",
        DB_MODE: "memory",
        JWT_SECRET: testJwtSecret,
        ADMIN_EMAIL: testAdminEmail,
        ADMIN_PASSWORD: testAdminPassword,
        GEMINI_API_KEY: "",
        ENABLE_DEMO_SIMULATOR: "false",
      },
      stdio: ["ignore", "pipe", "pipe"],
    });
    serverProc.stdout?.on("data", (d) => logs.push(d.toString()));
    serverProc.stderr?.on("data", (d) => logs.push(d.toString()));

    try {
      await waitForHealth(hasProdBuild ? 15000 : 40000);
    } catch (err) {
      throw new Error(
        `${(err as Error).message}\nServer logs:\n${logs.join("")}`
      );
    }
  }, 45000);

  afterAll(async () => {
    if (serverProc && !serverProc.killed) {
      serverProc.kill();
    }
  });

  it("returns ok on GET /api/health", async () => {
    const res = await fetch(`${BASE_URL}/api/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("handles signup, login, and role enforcement", async () => {
    const signupRes = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "fan1@test.local",
        password: "password123",
        name: "Fan One",
        role: "admin", // Must be ignored by server
      }),
    });
    expect(signupRes.status).toBe(201);
    const signupData = await signupRes.json();
    expect(signupData.token).toBeTruthy();
    expect(signupData.user.role).toBe("fan");
    fanToken = signupData.token;

    // Duplicate email rejected
    const dupRes = await fetch(`${BASE_URL}/api/auth/signup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "fan1@test.local",
        password: "password123",
        name: "Fan One",
      }),
    });
    expect(dupRes.status).toBe(409);

    // Admin login
    const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: testAdminEmail,
        password: testAdminPassword,
      }),
    });
    expect(loginRes.status).toBe(200);
    const loginData = await loginRes.json();
    expect(loginData.user.role).toBe("admin");
    adminToken = loginData.token;

    // Fan cannot call simulate
    const unauthSim = await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
      method: "POST",
    });
    expect(unauthSim.status).toBe(401);

    const fanSim = await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
      method: "POST",
      headers: { Authorization: `Bearer ${fanToken}` },
    });
    expect(fanSim.status).toBe(403);
  });

  it("fans out balls to 50 WS clients within 1s and replays missed balls on reconnect", async () => {
    const clients = await Promise.all(
      Array.from({ length: 50 }, () =>
        connectWs(`${WS_BASE_URL}?matchId=demo&since=0`)
      )
    );

    const receivedSeqs: number[][] = Array.from({ length: 50 }, () => []);
    const arrivalTimes: number[] = [];

    clients.forEach((ws, idx) => {
      ws.on("message", (raw) => {
        const msg = JSON.parse(raw.toString());
        if (msg.type === "ball") {
          receivedSeqs[idx].push(msg.seq);
          arrivalTimes.push(Date.now());
        }
      });
    });

    const sentAt = Date.now();
    const simRes = await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ runsBat: 4, extrasType: "none", isWicket: false }),
    });
    expect(simRes.status).toBe(200);
    const simData = await simRes.json();
    const targetSeq: number = simData.ball.seq;

    // Wait up to 1s for all 50 clients to receive targetSeq
    const deadline = sentAt + 1000;
    while (Date.now() < deadline) {
      const allGotIt = receivedSeqs.every((arr) => arr.includes(targetSeq));
      if (allGotIt) break;
      await new Promise((r) => setTimeout(r, 20));
    }

    for (let i = 0; i < 50; i++) {
      expect(receivedSeqs[i]).toContain(targetSeq);
    }
    const maxLatency = Math.max(...arrivalTimes) - sentAt;
    expect(maxLatency).toBeLessThan(1000);

    // Disconnect 5 clients, simulate 3 more balls, reconnect with since=targetSeq
    for (let i = 0; i < 5; i++) {
      clients[i].close();
    }

    for (let b = 0; b < 3; b++) {
      await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ runsBat: 1, extrasType: "none", isWicket: false }),
      });
    }

    const replayRes = await fetch(
      `${BASE_URL}/api/matches/demo/balls?since=${targetSeq}`
    );
    expect(replayRes.status).toBe(200);
    const replayData = await replayRes.json();
    expect(replayData.balls.length).toBe(3);
    expect(replayData.balls.map((b: { seq: number }) => b.seq)).toEqual([
      targetSeq + 1,
      targetSeq + 2,
      targetSeq + 3,
    ]);

    const reconnected = await connectWs(
      `${WS_BASE_URL}?matchId=demo&since=${targetSeq}`
    );
    const replayedSeqs: number[] = [];
    reconnected.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      if (msg.type === "ball") replayedSeqs.push(msg.seq);
    });

    await new Promise((r) => setTimeout(r, 250));
    expect(replayedSeqs).toEqual([targetSeq + 1, targetSeq + 2, targetSeq + 3]);

    reconnected.close();
    clients.slice(5).forEach((ws) => ws.close());
  });

  it("enforces prediction locking, no double predictions, and scoring", async () => {
    // Over 1 has already started (4 balls bowled above). Predicting Over 1 must be locked (409).
    const lockedRes = await fetch(`${BASE_URL}/api/matches/demo/predictions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ innings: 1, over: 1, bucket: "0-5" }),
    });
    expect(lockedRes.status).toBe(409);

    // Over 2 has NOT started yet. Predict 6-10 for Innings 1 Over 2.
    const okPred = await fetch(`${BASE_URL}/api/matches/demo/predictions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: "6-10" }),
    });
    expect(okPred.status).toBe(201);

    // Double prediction in same over rejected
    const dupPred = await fetch(`${BASE_URL}/api/matches/demo/predictions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ innings: 1, over: 2, bucket: "11+" }),
    });
    expect(dupPred.status).toBe(409);

    // Finish over 1 (2 more legal balls) + bowl 6 legal balls of over 2 with 1 run each (total 6 runs -> exact bucket 6-10!)
    await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ count: 2, runsBat: 1, extrasType: "none", isWicket: false }),
    });
    await fetch(`${BASE_URL}/api/matches/demo/simulate`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ count: 6, runsBat: 1, extrasType: "none", isWicket: false }),
    });

    const lbRes = await fetch(`${BASE_URL}/api/matches/demo/leaderboard`);
    expect(lbRes.status).toBe(200);
    const lbData = await lbRes.json();
    expect(lbData.leaderboard.length).toBeGreaterThanOrEqual(1);
    expect(lbData.leaderboard[0].points).toBe(10);
  });

  it("moderates abusive chat (422) and enforces 5-msg/10s rate limit (429)", async () => {
    const abuseRes = await fetch(`${BASE_URL}/api/matches/demo/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ text: "You are a fucking idiot!" }),
    });
    expect(abuseRes.status).toBe(422);

    for (let i = 1; i <= 5; i++) {
      const ok = await fetch(`${BASE_URL}/api/matches/demo/chat`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${fanToken}`,
        },
        body: JSON.stringify({ text: `Great shot #${i}!` }),
      });
      expect(ok.status).toBe(201);
    }

    const rateLimited = await fetch(`${BASE_URL}/api/matches/demo/chat`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${fanToken}`,
      },
      body: JSON.stringify({ text: "Message 6 should be limited" }),
    });
    expect(rateLimited.status).toBe(429);
  });

  it("answers grounded match questions and refuses ungrounded ones", async () => {
    const q1 = await fetch(`${BASE_URL}/api/matches/demo/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "Who is the top scorer?" }),
    });
    expect(q1.status).toBe(200);
    const a1 = await q1.json();
    expect(a1.answer).toMatch(/runs/i);

    const q2 = await fetch(`${BASE_URL}/api/matches/demo/ask`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ question: "What is the weather forecast tomorrow?" }),
    });
    expect(q2.status).toBe(200);
    const a2 = await q2.json();
    expect(a2.answer.toLowerCase()).toContain("cannot answer");
  });
});
