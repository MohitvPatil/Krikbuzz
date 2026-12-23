import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { FileRepository } from "@/lib/db/file-repo";

const tempDirs: string[] = [];

function createTempDataDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "krikbuzz-data-"));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  // Reset cached global state between tests
  (globalThis as unknown as { __krikbuzzFileDb?: unknown }).__krikbuzzFileDb =
    undefined;
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("FileRepository (/data persistence)", () => {
  it("initializes JSON collection files and persists data across reloads", async () => {
    const dir = createTempDataDir();
    const repo1 = new FileRepository(dir);
    await repo1.ensureInitialized();

    expect(fs.existsSync(path.join(dir, "matches.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "users.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "balls.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "predictions.json"))).toBe(true);
    expect(fs.existsSync(path.join(dir, "chat.json"))).toBe(true);

    const user = await repo1.createUser({
      id: crypto.randomUUID(),
      email: "persisted@example.com",
      passwordHash: "hash",
      name: "Persisted Fan",
      role: "fan",
    });

    const ball = await repo1.appendBall("demo", {
      matchId: "demo",
      cycleId: 1,
      innings: 1,
      over: 1,
      ballInOver: 1,
      batsman: "Rohit Sharma",
      nonStriker: "Yashasvi Jaiswal",
      bowler: "Mitchell Starc",
      runsBat: 4,
      extrasType: "none",
      extrasRuns: 0,
      totalRuns: 4,
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedPlayer: null,
      battingTeam: "India",
      bowlingTeam: "Australia",
      commentary: null,
    });

    await repo1.createPrediction({
      id: crypto.randomUUID(),
      matchId: "demo",
      cycleId: 1,
      userId: user.id,
      innings: 1,
      over: 1,
      bucket: "0-5",
    });
    await repo1.scorePredictionsForOver("demo", 1, 1, 1, 4);

    // Simulate process restart by clearing global cache and reading from disk
    (globalThis as unknown as { __krikbuzzFileDb?: unknown }).__krikbuzzFileDb =
      undefined;
    const repo2 = new FileRepository(dir);

    const loadedUser = await repo2.findUserByEmail("persisted@example.com");
    expect(loadedUser?.name).toBe("Persisted Fan");

    const loadedBalls = await repo2.getBallsSince("demo", 0);
    expect(loadedBalls.length).toBe(1);
    expect(loadedBalls[0].seq).toBe(ball.seq);

    const lb = await repo2.getLeaderboard("demo", 1);
    expect(lb[0].points).toBe(10);

    const matches = await repo2.listMatches();
    for (const fmt of ["T20", "ODI", "TEST"] as const) {
      const inFmt = matches.filter((m) => m.format === fmt);
      expect(inFmt.length).toBe(3);
      expect(inFmt.filter((m) => m.status === "live").length).toBe(1);
      expect(inFmt.filter((m) => m.status === "upcoming").length).toBe(2);
    }
  });
});
