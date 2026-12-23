import { describe, expect, it } from "vitest";
import {
  computeScorecard,
  formatOvers,
  isLegalDelivery,
} from "@/lib/cricket/engine";
import type { BallEvent, MatchInfo } from "@/lib/cricket/types";

const sampleMatch: MatchInfo = {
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
  lastSeq: 0,
  venue: "Mumbai",
};

function makeBall(overrides: Partial<BallEvent>): BallEvent {
  return {
    id: `b-${overrides.seq ?? 1}`,
    matchId: "demo",
    seq: 1,
    cycleId: 1,
    innings: 1,
    over: 1,
    ballInOver: 1,
    batsman: "Rohit Sharma",
    nonStriker: "Yashasvi Jaiswal",
    bowler: "Mitchell Starc",
    runsBat: 0,
    extrasType: "none",
    extrasRuns: 0,
    totalRuns: 0,
    isLegal: true,
    isWicket: false,
    wicketType: null,
    dismissedPlayer: null,
    battingTeam: "India",
    bowlingTeam: "Australia",
    commentary: null,
    createdAt: new Date().toISOString(),
    ...overrides,
  };
}

describe("Cricket Domain Engine", () => {
  it("formats legal balls into cricket overs", () => {
    expect(formatOvers(0)).toBe("0.0");
    expect(formatOvers(5)).toBe("0.5");
    expect(formatOvers(6)).toBe("1.0");
    expect(formatOvers(13)).toBe("2.1");
  });

  it("identifies legal vs illegal deliveries", () => {
    expect(isLegalDelivery("none")).toBe(true);
    expect(isLegalDelivery("bye")).toBe(true);
    expect(isLegalDelivery("legbye")).toBe(true);
    expect(isLegalDelivery("wide")).toBe(false);
    expect(isLegalDelivery("noball")).toBe(false);
  });

  it("computes runs, wickets, overs (legal balls only), and run rate accurately", () => {
    const balls: BallEvent[] = [
      makeBall({ seq: 1, ballInOver: 1, runsBat: 4, totalRuns: 4 }),
      makeBall({
        seq: 2,
        ballInOver: 1,
        extrasType: "wide",
        extrasRuns: 1,
        totalRuns: 1,
        isLegal: false,
      }),
      makeBall({ seq: 3, ballInOver: 2, runsBat: 6, totalRuns: 6 }),
      makeBall({
        seq: 4,
        ballInOver: 3,
        runsBat: 0,
        totalRuns: 0,
        isWicket: true,
        wicketType: "bowled",
        dismissedPlayer: "Rohit Sharma",
      }),
    ];

    const sc = computeScorecard(sampleMatch, balls);
    const inn1 = sc.innings[0];

    expect(inn1.runs).toBe(11);
    expect(inn1.wickets).toBe(1);
    expect(inn1.legalBalls).toBe(3);
    expect(inn1.overs).toBe("0.3");
    expect(inn1.runRate).toBe(22);

    const rohit = inn1.batting.find((b) => b.name === "Rohit Sharma")!;
    expect(rohit.runs).toBe(10);
    // Wide did NOT count as ball faced
    expect(rohit.balls).toBe(3);
    expect(rohit.fours).toBe(1);
    expect(rohit.sixes).toBe(1);
    expect(rohit.isOut).toBe(true);

    const starc = inn1.bowling.find((b) => b.name === "Mitchell Starc")!;
    expect(starc.overs).toBe("0.3");
    expect(starc.runsConceded).toBe(11);
    expect(starc.wickets).toBe(1);
  });

  it("supports 4-innings Test match target computation", () => {
    const testMatch: MatchInfo = {
      ...sampleMatch,
      id: "test-live",
      format: "TEST",
      inningsLimit: 4,
      oversLimit: 1,
    };

    // 1-over-per-innings miniature Test: Inn1=10, Inn2=6, Inn3=8 -> Inn4 target = (10+8)-6+1 = 13
    const balls: BallEvent[] = [
      ...Array.from({ length: 6 }, (_, i) =>
        makeBall({
          seq: i + 1,
          innings: 1,
          ballInOver: i + 1,
          runsBat: i === 0 ? 10 : 0,
          totalRuns: i === 0 ? 10 : 0,
        })
      ),
      ...Array.from({ length: 6 }, (_, i) =>
        makeBall({
          seq: 7 + i,
          innings: 2,
          ballInOver: i + 1,
          battingTeam: "Australia",
          bowlingTeam: "India",
          runsBat: i === 0 ? 6 : 0,
          totalRuns: i === 0 ? 6 : 0,
        })
      ),
      ...Array.from({ length: 6 }, (_, i) =>
        makeBall({
          seq: 13 + i,
          innings: 3,
          ballInOver: i + 1,
          runsBat: i === 0 ? 8 : 0,
          totalRuns: i === 0 ? 8 : 0,
        })
      ),
    ];

    const sc = computeScorecard(testMatch, balls);
    expect(sc.innings.length).toBe(3);
    expect(sc.currentInnings).toBe(4);
    expect(sc.target).toBe(13);
  });
});
