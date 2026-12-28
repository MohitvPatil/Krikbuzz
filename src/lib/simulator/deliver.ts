import { computeScorecard, isLegalDelivery } from "@/lib/cricket/engine";
import { getTeamLineup } from "@/lib/cricket/teams";
import type {
  BallEvent,
  ExtrasType,
  MatchFormat,
  MatchInfo,
  MatchScorecard,
} from "@/lib/cricket/types";
import { getRepository } from "@/lib/db";
import { getWsHub } from "@/lib/ws/hub";
import { getPostBallHooks } from "./post-ball";

export interface SimulateBallInput {
  runsBat?: number;
  extrasType?: ExtrasType;
  extrasRuns?: number;
  isWicket?: boolean;
  wicketType?: string;
}

function pickRandomOutcome(
  format: MatchFormat = "T20"
): Required<
  Pick<
    SimulateBallInput,
    "runsBat" | "extrasType" | "extrasRuns" | "isWicket" | "wicketType"
  >
> {
  const r = Math.random();

  if (format === "TEST") {
    if (r < 0.68) {
      return { runsBat: 0, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.87) {
      return { runsBat: 1, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.915) {
      return { runsBat: 2, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.97) {
      return { runsBat: 4, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.975) {
      return { runsBat: 6, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.985) {
      return { runsBat: 0, extrasType: "noball", extrasRuns: 1, isWicket: false, wicketType: "" };
    }
    const testWickets = ["caught behind", "caught slip", "bowled", "lbw"];
    const wt = testWickets[Math.floor(Math.random() * testWickets.length)];
    return { runsBat: 0, extrasType: "none", extrasRuns: 0, isWicket: true, wicketType: wt };
  }

  if (format === "ODI") {
    if (r < 0.45) {
      return { runsBat: 0, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.79) {
      return { runsBat: 1, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.87) {
      return { runsBat: 2, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.95) {
      return { runsBat: 4, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.97) {
      return { runsBat: 6, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
    }
    if (r < 0.985) {
      return { runsBat: 0, extrasType: "wide", extrasRuns: 1, isWicket: false, wicketType: "" };
    }
    const odiWickets = ["caught", "bowled", "lbw", "caught behind"];
    const wt = odiWickets[Math.floor(Math.random() * odiWickets.length)];
    return { runsBat: 0, extrasType: "none", extrasRuns: 0, isWicket: true, wicketType: wt };
  }

  // T20
  if (r < 0.30) {
    return { runsBat: 0, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.64) {
    return { runsBat: 1, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.74) {
    return { runsBat: 2, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.875) {
    return { runsBat: 4, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.935) {
    return { runsBat: 6, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.962) {
    return { runsBat: 0, extrasType: "wide", extrasRuns: 1, isWicket: false, wicketType: "" };
  }
  if (r < 0.975) {
    return { runsBat: 1, extrasType: "noball", extrasRuns: 1, isWicket: false, wicketType: "" };
  }
  const t20Wickets = ["caught", "bowled", "lbw", "caught behind"];
  const wt = t20Wickets[Math.floor(Math.random() * t20Wickets.length)];
  return { runsBat: 0, extrasType: "none", extrasRuns: 0, isWicket: true, wicketType: wt };
}

function chooseBowler(bowlingLineup: string[], over: number): string {
  // Realistic 2-bowler spells: pair 0&1 for first 6 overs, 2&3 for next 6, 4&1/0 afterwards
  const block = Math.floor((over - 1) / 6);
  const pairStart = (block * 2) % bowlingLineup.length;
  const pairSecond = (pairStart + 1) % bowlingLineup.length;
  return over % 2 === 1 ? bowlingLineup[pairStart] : bowlingLineup[pairSecond];
}

function deriveNextParticipants(
  match: MatchInfo,
  scorecard: MatchScorecard,
  cycleBalls: BallEvent[]
): {
  innings: number;
  over: number;
  ballInOver: number;
  battingTeam: string;
  bowlingTeam: string;
  batsman: string;
  nonStriker: string;
  bowler: string;
} {
  const innings = scorecard.currentInnings;
  const format = match.format || "T20";
  const isOddInnings = innings % 2 === 1;
  const battingTeam = isOddInnings ? match.teamA : match.teamB;
  const bowlingTeam = isOddInnings ? match.teamB : match.teamA;

  const battingLineup = getTeamLineup(battingTeam, format).batters;
  const bowlingLineup = getTeamLineup(bowlingTeam, format).bowlers;

  const innBalls = cycleBalls
    .filter((b) => b.innings === innings)
    .sort((a, b) => a.seq - b.seq);

  const innScore = scorecard.innings.find((i) => i.innings === innings);
  const legalCount = innScore?.legalBalls ?? 0;
  const over = Math.floor(legalCount / 6) + 1;
  const currentOverLegal = legalCount % 6;

  const bowler = chooseBowler(bowlingLineup, over);

  if (innBalls.length === 0) {
    return {
      innings,
      over,
      ballInOver: 0,
      battingTeam,
      bowlingTeam,
      batsman: battingLineup[0],
      nonStriker: battingLineup[1],
      bowler,
    };
  }

  const prev = innBalls[innBalls.length - 1];
  let striker = prev.batsman;
  let nonStriker = prev.nonStriker;

  const dismissedSet = new Set(
    innBalls
      .filter((b) => b.isWicket)
      .map((b) => b.dismissedPlayer || b.batsman)
  );
  const nextBatter =
    battingLineup.find(
      (name) => name !== striker && name !== nonStriker && !dismissedSet.has(name)
    ) ||
    battingLineup[Math.min(dismissedSet.size + 1, battingLineup.length - 1)];

  if (prev.isWicket) {
    const outPlayer = prev.dismissedPlayer || prev.batsman;
    if (outPlayer === striker) {
      striker = nextBatter;
    } else {
      nonStriker = nextBatter;
    }
  }

  const runningRuns =
    prev.extrasType === "wide"
      ? Math.max(0, prev.extrasRuns - 1)
      : prev.runsBat +
        (prev.extrasType === "bye" || prev.extrasType === "legbye"
          ? prev.extrasRuns
          : 0);
  if (runningRuns % 2 === 1) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  if (prev.isLegal && prev.ballInOver === 6) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  return {
    innings,
    over,
    ballInOver: currentOverLegal,
    battingTeam,
    bowlingTeam,
    batsman: striker,
    nonStriker,
    bowler,
  };
}

export async function deliverBall(
  matchId: string,
  input?: SimulateBallInput,
  preloadedMatch?: MatchInfo
): Promise<{
  ball: BallEvent;
  scorecard: MatchScorecard;
  backgroundTasks: Array<Promise<unknown>>;
}> {
  const repo = getRepository();
  const hub = getWsHub();

  let match = preloadedMatch ?? (await repo.getMatchById(matchId));
  if (!match) {
    throw new Error(`Match not found: ${matchId}`);
  }

  let cycleBalls = await repo.getCycleBalls(matchId, match.currentCycle);
  let scorecard = computeScorecard(match, cycleBalls);

  const inningsLimit = match.inningsLimit ?? (match.format === "TEST" ? 4 : 2);
  const finalInn = scorecard.innings.find((i) => i.innings === inningsLimit);
  if (finalInn?.completed || scorecard.resultText) {
    match = await repo.advanceMatchCycle(matchId);
    cycleBalls = [];
    scorecard = computeScorecard(match, cycleBalls);
    await hub.publishEvent(matchId, {
      type: "cycle_reset",
      matchId,
      cycleId: match.currentCycle,
      scorecard,
    });
  }

  const state = deriveNextParticipants(match, scorecard, cycleBalls);
  const outcome = {
    ...pickRandomOutcome(match.format || "T20"),
    ...(input || {}),
  };

  const extrasType: ExtrasType = outcome.extrasType ?? "none";
  const legal = isLegalDelivery(extrasType);
  const runsBat = Math.max(0, Math.min(6, outcome.runsBat ?? 0));
  const extrasRuns =
    outcome.extrasRuns !== undefined
      ? Math.max(0, outcome.extrasRuns)
      : extrasType === "wide" || extrasType === "noball"
        ? 1
        : 0;
  const totalRuns = runsBat + extrasRuns;
  const isWicket = Boolean(outcome.isWicket);
  const ballInOver = legal ? state.ballInOver + 1 : state.ballInOver;

  const ball = await repo.appendBall(matchId, {
    matchId,
    cycleId: match.currentCycle,
    innings: state.innings,
    over: state.over,
    ballInOver,
    batsman: state.batsman,
    nonStriker: state.nonStriker,
    bowler: state.bowler,
    runsBat,
    extrasType,
    extrasRuns,
    totalRuns,
    isLegal: legal,
    isWicket,
    wicketType: isWicket ? outcome.wicketType || "caught" : null,
    dismissedPlayer: isWicket ? state.batsman : null,
    battingTeam: state.battingTeam,
    bowlingTeam: state.bowlingTeam,
    commentary: null,
  });

  const updatedBalls = [...cycleBalls, ball];
  const updatedScorecard = computeScorecard(match, updatedBalls);

  await hub.publishEvent(matchId, {
    type: "ball",
    seq: ball.seq,
    matchId,
    ball,
    scorecard: updatedScorecard,
  });

  const activeInn = updatedScorecard.innings.find(
    (i) => i.innings === ball.innings
  );
  const overCompleted =
    (ball.isLegal && ball.ballInOver === 6) || Boolean(activeInn?.completed);

  if (overCompleted) {
    const overRuns = updatedBalls
      .filter((b) => b.innings === ball.innings && b.over === ball.over)
      .reduce((sum, b) => sum + b.totalRuns, 0);

    const scoredCount = await repo.scorePredictionsForOver(
      matchId,
      match.currentCycle,
      ball.innings,
      ball.over,
      overRuns
    );

    if (scoredCount > 0) {
      const leaderboard = await repo.getLeaderboard(matchId);
      await hub.publishEvent(matchId, {
        type: "leaderboard",
        matchId,
        leaderboard,
      });
    }
  }

  const hooks = getPostBallHooks();
  const backgroundTasks: Array<Promise<unknown>> = [];

  if (hooks.onCommentary) {
    const task = hooks.onCommentary(ball, updatedScorecard).catch((err) => {
      console.warn("Async commentary hook error:", err);
    });
    backgroundTasks.push(task);
  }
  if (activeInn?.completed && hooks.onInningsComplete) {
    const task = hooks
      .onInningsComplete(match, ball.innings, updatedScorecard, updatedBalls)
      .catch((err) => {
        console.warn("Async innings summary hook error:", err);
      });
    backgroundTasks.push(task);
  }
  if (ball.isWicket && hooks.onWicket) {
    const task = hooks.onWicket(match, ball, updatedScorecard).catch((err) => {
      console.warn("Async wicket push hook error:", err);
    });
    backgroundTasks.push(task);
  }

  return { ball, scorecard: updatedScorecard, backgroundTasks };
}
