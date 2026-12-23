import { describe, expect, it } from "vitest";
import { answerMatchQuestion, buildMatchFactContext } from "@/lib/ai/ask";
import type { BallEvent, MatchInfo } from "@/lib/cricket/types";
import { calculatePredictionPoints, getBucketForRuns } from "@/lib/predictions";

describe("Prediction Scoring", () => {
  it("maps run totals to the right bucket", () => {
    expect(getBucketForRuns(0)).toBe("0-5");
    expect(getBucketForRuns(5)).toBe("0-5");
    expect(getBucketForRuns(6)).toBe("6-10");
    expect(getBucketForRuns(10)).toBe("6-10");
    expect(getBucketForRuns(11)).toBe("11+");
  });

  it("awards 10 for exact match, 3 for adjacent, 0 otherwise", () => {
    expect(calculatePredictionPoints("0-5", 4)).toBe(10);
    expect(calculatePredictionPoints("0-5", 8)).toBe(3);
    expect(calculatePredictionPoints("0-5", 14)).toBe(0);

    expect(calculatePredictionPoints("6-10", 7)).toBe(10);
    expect(calculatePredictionPoints("6-10", 2)).toBe(3);
    expect(calculatePredictionPoints("6-10", 15)).toBe(3);

    expect(calculatePredictionPoints("11+", 12)).toBe(10);
    expect(calculatePredictionPoints("11+", 9)).toBe(3);
    expect(calculatePredictionPoints("11+", 3)).toBe(0);
  });
});

describe("AI Grounding & Refusal", () => {
  const match: MatchInfo = {
    id: "demo",
    title: "India vs Australia",
    format: "T20",
    inningsLimit: 2,
    teamA: "India",
    teamAShort: "IND",
    teamB: "Australia",
    teamBShort: "AUS",
    oversLimit: 5,
    status: "live",
    currentCycle: 1,
    lastSeq: 2,
    venue: "Wankhede Stadium",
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
      batsman: "Virat Kohli",
      nonStriker: "Rohit Sharma",
      bowler: "Pat Cummins",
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
  ];

  it("extracts deterministic leaders from stored balls", () => {
    const facts = buildMatchFactContext(match, balls);
    expect(facts.leaders.topScorers[0].name).toBe("Virat Kohli");
    expect(facts.leaders.topScorers[0].runs).toBe(6);
  });

  it("refuses ungrounded external questions", async () => {
    const prevKey = process.env.GEMINI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    const ans = await answerMatchQuestion(
      "What is Virat Kohli's IPL salary?",
      match,
      balls
    );
    process.env.GEMINI_API_KEY = prevKey;
    expect(ans.toLowerCase()).toContain("cannot answer");
  });
});
