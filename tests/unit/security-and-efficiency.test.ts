import { afterEach, describe, expect, it } from "vitest";
import { moderateChatText } from "@/lib/ai/moderate";
import {
  buildMatchFactContext,
  formatCompactFactsForPrompt,
  solveMatchQuestionLocally,
} from "@/lib/cricket/stats-solver";
import type { BallEvent, MatchInfo } from "@/lib/cricket/types";
import { checkSlidingWindowRateLimit } from "@/lib/rate-limit";

afterEach(() => {
  const g = globalThis as unknown as {
    __krikbuzzRateLimitMap?: Map<string, number[]>;
  };
  g.__krikbuzzRateLimitMap = undefined;
});

describe("Harsh-word chat moderation", () => {
  it("allows clean cricket cheering and normal banter", async () => {
    expect((await moderateChatText("What a cracking cover drive!")).allowed).toBe(true);
    expect((await moderateChatText("Great shot #1!")).allowed).toBe(true);
    expect((await moderateChatText("Bad shot, should have left that outside off.")).allowed).toBe(true);
  });

  it("blocks profanity, leetspeak obfuscations, Hinglish slurs, and URL spam", async () => {
    expect((await moderateChatText("You are an idiot")).allowed).toBe(false);
    expect((await moderateChatText("f u c k this")).allowed).toBe(false);
    expect((await moderateChatText("total sh1t bowling")).allowed).toBe(false);
    expect((await moderateChatText("b.i.t.c.h")).allowed).toBe(false);
    expect((await moderateChatText("ye chutiya bowler hai")).allowed).toBe(false);
    expect((await moderateChatText("win prizes at https://spam.example.com")).allowed).toBe(false);
  });
});

describe("Internal stats solver (0-token calculations) & compact prompts", () => {
  const match: MatchInfo = {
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
    lastSeq: 6,
    venue: "Wankhede Stadium, Mumbai",
  };

  const balls: BallEvent[] = [
    {
      id: "1",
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
    {
      id: "2",
      matchId: "demo",
      seq: 2,
      cycleId: 1,
      innings: 1,
      over: 1,
      ballInOver: 2,
      batsman: "Abhishek Sharma",
      nonStriker: "Sanju Samson",
      bowler: "Mitchell Starc",
      runsBat: 6,
      extrasType: "none",
      extrasRuns: 0,
      totalRuns: 6,
      isLegal: true,
      isWicket: false,
      wicketType: null,
      dismissedPlayer: null,
      battingTeam: "India",
      bowlingTeam: "Australia",
      commentary: null,
      createdAt: new Date().toISOString(),
    },
    {
      id: "3",
      matchId: "demo",
      seq: 3,
      cycleId: 1,
      innings: 1,
      over: 1,
      ballInOver: 3,
      batsman: "Abhishek Sharma",
      nonStriker: "Sanju Samson",
      bowler: "Mitchell Starc",
      runsBat: 0,
      extrasType: "none",
      extrasRuns: 0,
      totalRuns: 0,
      isLegal: true,
      isWicket: true,
      wicketType: "bowled",
      dismissedPlayer: "Abhishek Sharma",
      battingTeam: "India",
      bowlingTeam: "Australia",
      commentary: null,
      createdAt: new Date().toISOString(),
    },
  ];

  it("answers stats questions deterministically without AI tokens", () => {
    const facts = buildMatchFactContext(match, balls);

    expect(solveMatchQuestionLocally("Who is the top scorer?", facts)).toContain("Abhishek Sharma");
    expect(solveMatchQuestionLocally("Who has the most wickets?", facts)).toContain("Mitchell Starc");
    expect(solveMatchQuestionLocally("How many boundaries and extras?", facts)).toContain("1 fours, 1 sixes");
    expect(solveMatchQuestionLocally("What is the fall of wickets?", facts)).toContain("1-10 (Abhishek Sharma, 0.3 ov)");
    expect(solveMatchQuestionLocally("How many runs in over 1?", facts)).toContain("10 runs, 1 wicket");
    expect(solveMatchQuestionLocally("Tell me about Abhishek Sharma", facts)).toContain("10 runs off 3 balls");

    const compact = formatCompactFactsForPrompt(facts);
    expect(compact.length).toBeLessThan(JSON.stringify(facts).length);
  });
});

describe("Shared sliding-window rate limiter", () => {
  it("enforces request limits and reports retryAfterSeconds", () => {
    for (let i = 0; i < 3; i++) {
      expect(checkSlidingWindowRateLimit("test:ip", 3, 10_000).allowed).toBe(true);
    }
    const blocked = checkSlidingWindowRateLimit("test:ip", 3, 10_000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });
});
