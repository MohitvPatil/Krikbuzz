import type {
  BallEvent,
  BatterStat,
  BowlerStat,
  ExtrasType,
  InningsScorecard,
  MatchInfo,
  MatchScorecard,
} from "./types";

export function formatOvers(legalBalls: number): string {
  const overs = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${overs}.${balls}`;
}

export function isLegalDelivery(extrasType: ExtrasType): boolean {
  return extrasType !== "wide" && extrasType !== "noball";
}

export function computeInningsScorecard(
  inningsNumber: number,
  balls: BallEvent[],
  oversLimit: number,
  target: number | null = null
): InningsScorecard | null {
  const inningsBalls = balls
    .filter((b) => b.innings === inningsNumber)
    .sort((a, b) => a.seq - b.seq);

  if (inningsBalls.length === 0) return null;

  const battingTeam = inningsBalls[0].battingTeam;
  const bowlingTeam = inningsBalls[0].bowlingTeam;

  let runs = 0;
  let wickets = 0;
  let legalBalls = 0;
  let extras = 0;

  const batterMap = new Map<string, BatterStat>();
  const bowlerMap = new Map<string, BowlerStat>();

  const ensureBatter = (name: string): BatterStat => {
    let entry = batterMap.get(name);
    if (!entry) {
      entry = {
        name,
        runs: 0,
        balls: 0,
        fours: 0,
        sixes: 0,
        strikeRate: 0,
        isOut: false,
        dismissal: null,
      };
      batterMap.set(name, entry);
    }
    return entry;
  };

  const ensureBowler = (name: string): BowlerStat => {
    let entry = bowlerMap.get(name);
    if (!entry) {
      entry = {
        name,
        legalBalls: 0,
        overs: "0.0",
        runsConceded: 0,
        wickets: 0,
        economy: 0,
      };
      bowlerMap.set(name, entry);
    }
    return entry;
  };

  for (const ball of inningsBalls) {
    runs += ball.totalRuns;
    extras += ball.extrasRuns;
    if (ball.isLegal) legalBalls += 1;
    if (ball.isWicket) wickets += 1;

    const batter = ensureBatter(ball.batsman);
    ensureBatter(ball.nonStriker);

    // Wides do not count as a ball faced by the batter
    if (ball.extrasType !== "wide") {
      batter.balls += 1;
    }
    batter.runs += ball.runsBat;
    if (ball.runsBat === 4) batter.fours += 1;
    if (ball.runsBat === 6) batter.sixes += 1;
    batter.strikeRate =
      batter.balls > 0
        ? Number(((batter.runs * 100) / batter.balls).toFixed(1))
        : 0;

    if (ball.isWicket) {
      const dismissedName = ball.dismissedPlayer || ball.batsman;
      const dismissedBatter = ensureBatter(dismissedName);
      dismissedBatter.isOut = true;
      dismissedBatter.dismissal = ball.wicketType
        ? `${ball.wicketType} b ${ball.bowler}`
        : `out b ${ball.bowler}`;
    }

    const bowler = ensureBowler(ball.bowler);
    if (ball.isLegal) {
      bowler.legalBalls += 1;
      bowler.overs = formatOvers(bowler.legalBalls);
    }
    // Byes and legbyes are not charged to the bowler
    if (ball.extrasType !== "bye" && ball.extrasType !== "legbye") {
      bowler.runsConceded += ball.totalRuns;
    }
    if (ball.isWicket && ball.wicketType !== "run out") {
      bowler.wickets += 1;
    }
    bowler.economy =
      bowler.legalBalls > 0
        ? Number(((bowler.runsConceded * 6) / bowler.legalBalls).toFixed(2))
        : 0;
  }

  const maxLegalBalls = oversLimit * 6;
  const chasedTarget = target !== null && runs >= target;
  const completed =
    wickets >= 10 || legalBalls >= maxLegalBalls || chasedTarget;

  return {
    innings: inningsNumber,
    battingTeam,
    bowlingTeam,
    runs,
    wickets,
    legalBalls,
    overs: formatOvers(legalBalls),
    runRate:
      legalBalls > 0 ? Number(((runs * 6) / legalBalls).toFixed(2)) : 0,
    extras,
    batting: Array.from(batterMap.values()),
    bowling: Array.from(bowlerMap.values()),
    completed,
  };
}

export function computeScorecard(
  match: Pick<MatchInfo, "id" | "oversLimit" | "currentCycle" | "teamA" | "teamB">,
  allBalls: BallEvent[]
): MatchScorecard {
  const cycleBalls = allBalls
    .filter((b) => b.cycleId === match.currentCycle)
    .sort((a, b) => a.seq - b.seq);

  if (cycleBalls.length === 0) {
    return {
      matchId: match.id,
      cycleId: match.currentCycle,
      currentInnings: 1,
      currentOver: 1,
      activeOverStarted: false,
      target: null,
      requiredRuns: null,
      ballsRemaining: match.oversLimit * 6,
      requiredRunRate: null,
      resultText: null,
      innings: [
        {
          innings: 1,
          battingTeam: match.teamA,
          bowlingTeam: match.teamB,
          runs: 0,
          wickets: 0,
          legalBalls: 0,
          overs: "0.0",
          runRate: 0,
          extras: 0,
          batting: [],
          bowling: [],
          completed: false,
        },
      ],
      currentStriker: null,
      currentNonStriker: null,
      currentBowler: null,
      lastBallSeq: 0,
    };
  }

  const inn1 = computeInningsScorecard(1, cycleBalls, match.oversLimit, null);
  const target = inn1 ? inn1.runs + 1 : null;
  const inn2 = computeInningsScorecard(2, cycleBalls, match.oversLimit, target);

  const inningsList: InningsScorecard[] = [];
  if (inn1) inningsList.push(inn1);
  if (inn2) inningsList.push(inn2);

  const activeInnings =
    inn2 || (inn1?.completed ? null : inn1) || inn1!;

  let currentInnings = activeInnings.innings;
  let currentOver = Math.floor(activeInnings.legalBalls / 6) + 1;
  let activeOverStarted = activeInnings.legalBalls % 6 !== 0;

  // Check if there is an illegal delivery already bowled in the upcoming over
  const latestBall = cycleBalls[cycleBalls.length - 1];
  if (
    latestBall.innings === currentInnings &&
    latestBall.over === currentOver &&
    !latestBall.isLegal
  ) {
    activeOverStarted = true;
  }

  if (inn1?.completed && !inn2) {
    currentInnings = 2;
    currentOver = 1;
    activeOverStarted = false;
  }

  let requiredRuns: number | null = null;
  let ballsRemaining: number | null = null;
  let requiredRunRate: number | null = null;
  let resultText: string | null = null;

  if (inn1?.completed && inn2 && target !== null) {
    const maxBalls = match.oversLimit * 6;
    ballsRemaining = Math.max(0, maxBalls - inn2.legalBalls);
    requiredRuns = Math.max(0, target - inn2.runs);
    if (inn2.runs >= target) {
      const wicketsLeft = 10 - inn2.wickets;
      resultText = `${inn2.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}`;
    } else if (inn2.completed) {
      if (inn2.runs === inn1.runs) {
        resultText = "Match tied!";
      } else {
        const margin = inn1.runs - inn2.runs;
        resultText = `${inn1.battingTeam} won by ${margin} run${margin === 1 ? "" : "s"}`;
      }
    } else if (ballsRemaining > 0) {
      requiredRunRate = Number(((requiredRuns * 6) / ballsRemaining).toFixed(2));
    }
  }

  return {
    matchId: match.id,
    cycleId: match.currentCycle,
    currentInnings,
    currentOver: Math.min(currentOver, match.oversLimit),
    activeOverStarted,
    target: inn1?.completed ? target : null,
    requiredRuns,
    ballsRemaining,
    requiredRunRate,
    resultText,
    innings: inningsList,
    currentStriker: latestBall.batsman,
    currentNonStriker: latestBall.nonStriker,
    currentBowler: latestBall.bowler,
    lastBallSeq: latestBall.seq,
  };
}
