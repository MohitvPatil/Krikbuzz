import { afterEach, describe, expect, it } from "vitest";
import { answerMatchQuestion } from "@/lib/ai/ask";
import {
  handleGeminiError,
  parseGeminiJson,
  tryAcquireGeminiSlot,
} from "@/lib/ai/gemini";
import type { BallEvent, MatchInfo } from "@/lib/cricket/types";

function resetGeminiState() {
  const g = globalThis as unknown as {
    __krikbuzzGeminiTimestamps?: number[];
    __krikbuzzGeminiCooldownUntil?: number;
    __krikbuzzGeminiLastBgAt?: number;
  };
  g.__krikbuzzGeminiTimestamps = undefined;
  g.__krikbuzzGeminiCooldownUntil = undefined;
  g.__krikbuzzGeminiLastBgAt = undefined;
}

afterEach(() => {
  resetGeminiState();
  delete process.env.GEMINI_RPM_LIMIT;
});

describe("Gemini AI rate limiter & JSON helpers", () => {
  it("reserves interactive slots for Ask/Moderation ahead of background commentary", () => {
    process.env.GEMINI_RPM_LIMIT = "15";

    // First background call is allowed; immediate second background call is spaced by interval
    expect(tryAcquireGeminiSlot("background")).toBe(true);
    expect(tryAcquireGeminiSlot("background")).toBe(false);

    // Interactive calls (Ask / Moderation) can still use reserved RPM budget immediately
    for (let i = 0; i < 8; i++) {
      expect(tryAcquireGeminiSlot("interactive")).toBe(true);
    }
  });

  it("enforces cooldown after a 429 RESOURCE_EXHAUSTED error", () => {
    process.env.GEMINI_RPM_LIMIT = "15";
    handleGeminiError("Test", {
      status: 429,
      message: "RESOURCE_EXHAUSTED retryDelay: \"10s\"",
    });

    expect(tryAcquireGeminiSlot("interactive")).toBe(false);
    expect(tryAcquireGeminiSlot("background")).toBe(false);
  });

  it("parses plain and markdown-fenced JSON responses safely", () => {
    expect(parseGeminiJson<{ allowed: boolean }>('{"allowed":false}')).toEqual({
      allowed: false,
    });
    expect(
      parseGeminiJson<{ highlights: string[] }>(
        '```json\n{"highlights":["A","B","C"]}\n```'
      )
    ).toEqual({ highlights: ["A", "B", "C"] });
    expect(parseGeminiJson("not json")).toBeNull();
  });

  it("refuses predictive/speculative questions and answers current crease facts", async () => {
    const sampleMatch: MatchInfo = {
      id: "demo",
      title: "India vs Australia",
      format: "T20",
      inningsLimit: 2,
      teamA: "India",
      teamAShort: "IND",
      teamB: "Australia",
      teamBShort: "AUS",
      oversLimit: 20,
      status: "live",
      currentCycle: 1,
      lastSeq: 1,
      venue: "Wankhede Stadium, Mumbai",
    };
    const sampleBalls: BallEvent[] = [
      {
        id: "b1",
        matchId: "demo",
        seq: 1,
        cycleId: 1,
        innings: 1,
        over: 1,
        ballInOver: 1,
        batsman: "Abhishek Sharma",
        nonStriker: "Sanju Samson",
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
        createdAt: new Date().toISOString(),
      },
    ];

    const predAnswer = await answerMatchQuestion(
      "Who will win this match and what will the final score be?",
      sampleMatch,
      sampleBalls
    );
    expect(predAnswer.toLowerCase()).toContain("cannot answer");

    const creaseAnswer = await answerMatchQuestion(
      "Who is batting right now?",
      sampleMatch,
      sampleBalls
    );
    expect(creaseAnswer).toContain("Abhishek Sharma");
    expect(creaseAnswer).toContain("Sanju Samson");
  });
});
