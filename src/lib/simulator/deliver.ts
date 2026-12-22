import { computeScorecard, isLegalDelivery } from "@/lib/cricket/engine";
import type {
  BallEvent,
  ExtrasType,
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

const TEAM_LINEUPS: Record<
  string,
  { batters: string[]; bowlers: string[] }
> = {
  India: {
    batters: [
      "Rohit Sharma",
      "Yashasvi Jaiswal",
      "Virat Kohli",
      "Suryakumar Yadav",
      "Rishabh Pant",
      "Hardik Pandya",
      "Ravindra Jadeja",
      "Axar Patel",
      "Kuldeep Yadav",
      "Jasprit Bumrah",
      "Arshdeep Singh",
    ],
    bowlers: [
      "Jasprit Bumrah",
      "Arshdeep Singh",
      "Hardik Pandya",
      "Axar Patel",
      "Kuldeep Yadav",
    ],
  },
  Australia: {
    batters: [
      "Travis Head",
      "Mitchell Marsh",
      "Glenn Maxwell",
      "Marcus Stoinis",
      "Tim David",
      "Matthew Wade",
      "Pat Cummins",
      "Mitchell Starc",
      "Adam Zampa",
      "Josh Hazlewood",
      "Nathan Ellis",
    ],
    bowlers: [
      "Mitchell Starc",
      "Josh Hazlewood",
      "Pat Cummins",
      "Adam Zampa",
      "Glenn Maxwell",
    ],
  },
};

function getLineup(teamName: string) {
  return (
    TEAM_LINEUPS[teamName] || {
      batters: Array.from({ length: 11 }, (_, i) => `${teamName} Batter ${i + 1}`),
      bowlers: Array.from({ length: 5 }, (_, i) => `${teamName} Bowler ${i + 1}`),
    }
  );
}

function pickRandomOutcome(): Required<
  Pick<
    SimulateBallInput,
    "runsBat" | "extrasType" | "extrasRuns" | "isWicket" | "wicketType"
  >
> {
  const r = Math.random();
  if (r < 0.28) {
    return { runsBat: 0, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.62) {
    return { runsBat: 1, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.74) {
    return { runsBat: 2, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.87) {
    return { runsBat: 4, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.93) {
    return { runsBat: 6, extrasType: "none", extrasRuns: 0, isWicket: false, wicketType: "" };
  }
  if (r < 0.96) {
    return { runsBat: 0, extrasType: "wide", extrasRuns: 1, isWicket: false, wicketType: "" };
  }
  if (r < 0.975) {
    return { runsBat: 1, extrasType: "noball", extrasRuns: 1, isWicket: false, wicketType: "" };
  }
  const wicketTypes = ["caught", "bowled", "lbw", "caught behind"];
  const wt = wicketTypes[Math.floor(Math.random() * wicketTypes.length)];
  return { runsBat: 0, extrasType: "none", extrasRuns: 0, isWicket: true, wicketType: wt };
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
  const battingTeam = innings === 1 ? match.teamA : match.teamB;
  const bowlingTeam = innings === 1 ? match.teamB : match.teamA;

  const battingLineup = getLineup(battingTeam).batters;
  const bowlingLineup = getLineup(bowlingTeam).bowlers;

  const innBalls = cycleBalls
    .filter((b) => b.innings === innings)
    .sort((a, b) => a.seq - b.seq);

  const innScore = scorecard.innings.find((i) => i.innings === innings);
  const legalCount = innScore?.legalBalls ?? 0;
  const over = Math.floor(legalCount / 6) + 1;
  const currentOverLegal = legalCount % 6;

  // Bowler rotates by over index
  const bowler = bowlingLineup[(over - 1) % bowlingLineup.length];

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

  // Determine next batter index if previous ball was a wicket
  const dismissedSet = new Set(
    innBalls
      .filter((b) => b.isWicket)
      .map((b) => b.dismissedPlayer || b.batsman)
  );
  const nextBatter =
    battingLineup.find(
      (name) => name !== striker && name !== nonStriker && !dismissedSet.has(name)
    ) || battingLineup[Math.min(dismissedSet.size + 1, battingLineup.length - 1)];

  if (prev.isWicket) {
    const outPlayer = prev.dismissedPlayer || prev.batsman;
    if (outPlayer === striker) {
      striker = nextBatter;
    } else {
      nonStriker = nextBatter;
    }
  }

  // Rotate strike on odd runs scored off bat / byes / legbyes
  const runningRuns =
    prev.extrasType === "wide" ? Math.max(0, prev.extrasRuns - 1) : prev.runsBat + (prev.extrasType === "bye" || prev.extrasType === "legbye" ? prev.extrasRuns : 0);
  if (runningRuns % 2 === 1) {
    [striker, nonStriker] = [nonStriker, striker];
  }

  // Rotate strike at end of completed over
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
  input?: SimulateBallInput
): Promise<{ ball: BallEvent; scorecard: MatchScorecard }> {
  const repo = getRepository();
  const hub = getWsHub();

  let match = await repo.getMatchById(matchId);
  if (!match) {
    throw new Error(`Match not found: ${matchId}`);
  }

  let cycleBalls = await repo.getCycleBalls(matchId, match.currentCycle);
  let scorecard = computeScorecard(match, cycleBalls);

  // If match is over (2nd innings completed or target chased), start next cycle seamlessly
  const inn2 = scorecard.innings.find((i) => i.innings === 2);
  if (inn2?.completed || scorecard.resultText) {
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
    ...pickRandomOutcome(),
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

  // Immediately fan out ball over WebSocket (< 1s SLA)
  await hub.publishEvent(matchId, {
    type: "ball",
    seq: ball.seq,
    matchId,
    ball,
    scorecard: updatedScorecard,
  });

  // Check if over just completed or innings ended during this over -> score predictions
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
      const leaderboard = await repo.getLeaderboard(matchId, match.currentCycle);
      await hub.publishEvent(matchId, {
        type: "leaderboard",
        matchId,
        leaderboard,
      });
    }
  }

  // Trigger non-blocking post-ball hooks (AI commentary, innings summary, wicket push)
  const hooks = getPostBallHooks();
  if (hooks.onCommentary) {
    void hooks.onCommentary(ball, updatedScorecard).catch((err) => {
      console.warn("Async commentary hook error:", err);
    });
  }
  if (activeInn?.completed && hooks.onInningsComplete) {
    void hooks
      .onInningsComplete(match, ball.innings, updatedScorecard, updatedBalls)
      .catch((err) => {
        console.warn("Async innings summary hook error:", err);
      });
  }
  if (ball.isWicket && hooks.onWicket) {
    void hooks.onWicket(match, ball, updatedScorecard).catch((err) => {
      console.warn("Async wicket push hook error:", err);
    });
  }

  return { ball, scorecard: updatedScorecard };
}
