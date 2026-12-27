import { afterEach, describe, expect, it, vi } from "vitest";
import webpush from "web-push";
import { getRepository } from "@/lib/db";
import type { BallEvent, MatchInfo, MatchScorecard } from "@/lib/cricket/types";
import { sendWicketPushNotifications } from "@/lib/push";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Wicket push notifications", () => {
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
    lastSeq: 10,
    venue: "Wankhede",
    scheduledAt: null,
  };

  const sampleScorecard: MatchScorecard = {
    matchId: "demo",
    cycleId: 1,
    currentInnings: 1,
    currentOver: 2,
    activeOverStarted: true,
    target: null,
    requiredRuns: null,
    ballsRemaining: 111,
    requiredRunRate: null,
    resultText: null,
    currentStriker: "Virat Kohli",
    currentNonStriker: "Rohit Sharma",
    currentBowler: "Mitchell Starc",
    lastBallSeq: 10,
    innings: [
      {
        innings: 1,
        battingTeam: "India",
        bowlingTeam: "Australia",
        runs: 18,
        wickets: 1,
        legalBalls: 9,
        overs: "1.3",
        runRate: 12.0,
        extras: 0,
        batting: [],
        bowling: [],
        completed: false,
      },
    ],
  };

  const wicketBall: BallEvent = {
    id: "b10",
    matchId: "demo",
    seq: 10,
    cycleId: 1,
    innings: 1,
    over: 2,
    ballInOver: 3,
    batsman: "Shubman Gill",
    nonStriker: "Rohit Sharma",
    bowler: "Mitchell Starc",
    runsBat: 0,
    extrasType: "none",
    extrasRuns: 0,
    totalRuns: 0,
    isLegal: true,
    isWicket: true,
    wicketType: "bowled",
    dismissedPlayer: "Shubman Gill",
    battingTeam: "India",
    bowlingTeam: "Australia",
    commentary: "Clean bowled!",
    createdAt: new Date().toISOString(),
  };

  it("ignores non-wicket balls without calling webpush", async () => {
    const spy = vi.spyOn(webpush, "sendNotification").mockResolvedValue({} as never);
    await sendWicketPushNotifications(
      sampleMatch,
      { ...wicketBall, isWicket: false },
      sampleScorecard
    );
    expect(spy).not.toHaveBeenCalled();
  });

  it("dispatches push payload on wickets and prunes 410 endpoints", async () => {
    process.env.DB_MODE = "memory";
    const repo = getRepository();
    await repo.ensureInitialized();

    const validEndpoint = "https://push.example.test/valid";
    const goneEndpoint = "https://push.example.test/gone";

    await repo.savePushSubscription({
      id: "sub-1",
      userId: null,
      endpoint: validEndpoint,
      p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7Dk=",
      auth: "tBHItJI5svbpez7KI4CCXg==",
    });
    await repo.savePushSubscription({
      id: "sub-2",
      userId: null,
      endpoint: goneEndpoint,
      p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7Dk=",
      auth: "tBHItJI5svbpez7KI4CCXg==",
    });

    const spy = vi
      .spyOn(webpush, "sendNotification")
      .mockImplementation(async (sub) => {
        if (sub.endpoint === goneEndpoint) {
          throw { statusCode: 410 };
        }
        return {} as never;
      });

    await sendWicketPushNotifications(sampleMatch, wicketBall, sampleScorecard);

    expect(spy).toHaveBeenCalledTimes(2);
    const [, sentPayload] = spy.mock.calls[0];
    const parsed = JSON.parse(String(sentPayload));
    expect(parsed.title).toContain("WICKET! India 18/1 (1.3 ov)");
    expect(parsed.body).toContain("Shubman Gill bowled b Mitchell Starc");
    expect(parsed.tag).toBe("wicket-demo-10");

    const remaining = await repo.listPushSubscriptions();
    expect(remaining.map((r) => r.endpoint)).toEqual([validEndpoint]);
  });
});
