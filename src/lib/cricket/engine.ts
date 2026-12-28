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

export interface InningsExtrasAndFoW {
  wides: number;
  noballs: number;
  byes: number;
  legbyes: number;
  fours: number;
  sixes: number;
  fallOfWickets: string[];
}

export function computeInningsExtrasAndFoW(
  innBalls: BallEvent[]
): InningsExtrasAndFoW {
  const ordered = [...innBalls].sort((a, b) => a.seq - b.seq);
  let wides = 0;
  let noballs = 0;
  let byes = 0;
  let legbyes = 0;
  let fours = 0;
  let sixes = 0;
  const fallOfWickets: string[] = [];
  let runningScore = 0;
  let runningWickets = 0;
  let runningLegal = 0;

  for (const b of ordered) {
    runningScore += b.totalRuns;
    if (b.isLegal) runningLegal += 1;
    if (b.runsBat === 4) fours += 1;
    if (b.runsBat === 6) sixes += 1;

    if (b.extrasType === "wide") wides += b.extrasRuns;
    else if (b.extrasType === "noball") noballs += b.extrasRuns;
    else if (b.extrasType === "bye") byes += b.extrasRuns;
    else if (b.extrasType === "legbye") legbyes += b.extrasRuns;

    if (b.isWicket) {
      runningWickets += 1;
      fallOfWickets.push(
        `${runningWickets}-${runningScore} (${
          b.dismissedPlayer || b.batsman
        }, ${formatOvers(runningLegal)} ov)`
      );
    }
  }

  return { wides, noballs, byes, legbyes, fours, sixes, fallOfWickets };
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
  match: Pick<
    MatchInfo,
    "id" | "oversLimit" | "currentCycle" | "teamA" | "teamB"
  > &
    Partial<Pick<MatchInfo, "format" | "inningsLimit">>,
  allBalls: BallEvent[]
): MatchScorecard {
  const inningsLimit =
    match.inningsLimit ?? (match.format === "TEST" ? 4 : 2);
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

  const inningsList: InningsScorecard[] = [];
  for (let i = 1; i <= inningsLimit; i++) {
    let targetForInn: number | null = null;
    if (inningsLimit === 2 && i === 2 && inningsList[0]?.completed) {
      targetForInn = inningsList[0].runs + 1;
    } else if (
      inningsLimit === 4 &&
      i === 4 &&
      inningsList[0] &&
      inningsList[1] &&
      inningsList[2]?.completed
    ) {
      targetForInn =
        inningsList[0].runs + inningsList[2].runs - inningsList[1].runs + 1;
    }
    const inn = computeInningsScorecard(
      i,
      cycleBalls,
      match.oversLimit,
      targetForInn
    );
    if (inn) inningsList.push(inn);
    else break;
  }

  const latestInnings = inningsList[inningsList.length - 1];
  let currentInnings = latestInnings.innings;
  let currentOver = Math.floor(latestInnings.legalBalls / 6) + 1;
  let activeOverStarted = latestInnings.legalBalls % 6 !== 0;

  const latestBall = cycleBalls[cycleBalls.length - 1];
  if (
    latestBall.innings === currentInnings &&
    latestBall.over === currentOver &&
    !latestBall.isLegal
  ) {
    activeOverStarted = true;
  }

  let target: number | null = null;
  let requiredRuns: number | null = null;
  let ballsRemaining: number | null = null;
  let requiredRunRate: number | null = null;
  let resultText: string | null = null;

  if (inningsLimit === 2) {
    const inn1 = inningsList[0];
    const inn2 = inningsList[1];
    if (inn1?.completed) {
      target = inn1.runs + 1;
      if (!inn2) {
        currentInnings = 2;
        currentOver = 1;
        activeOverStarted = false;
      } else {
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
          requiredRunRate = Number(
            ((requiredRuns * 6) / ballsRemaining).toFixed(2)
          );
        }
      }
    }
  } else {
    // 4-innings Test match logic
    const [inn1, inn2, inn3, inn4] = inningsList;
    if (latestInnings.completed && latestInnings.innings < inningsLimit) {
      if (inn3?.completed && inn1.runs + inn3.runs < inn2.runs) {
        const margin = inn2.runs - (inn1.runs + inn3.runs);
        resultText = `${inn2.battingTeam} won by an innings and ${margin} runs`;
      } else {
        currentInnings = latestInnings.innings + 1;
        currentOver = 1;
        activeOverStarted = false;
      }
    }
    if (inn1 && inn2 && inn3?.completed) {
      const computedTarget = inn1.runs + inn3.runs - inn2.runs + 1;
      if (computedTarget > 0) {
        target = computedTarget;
        if (inn4) {
          requiredRuns = Math.max(0, target - inn4.runs);
          ballsRemaining = Math.max(
            0,
            match.oversLimit * 6 - inn4.legalBalls
          );
          if (inn4.runs >= target) {
            const wicketsLeft = 10 - inn4.wickets;
            resultText = `${inn4.battingTeam} won by ${wicketsLeft} wicket${wicketsLeft === 1 ? "" : "s"}`;
          } else if (inn4.completed) {
            if (inn4.runs === target - 1) {
              resultText = "Match tied!";
            } else {
              const margin = target - 1 - inn4.runs;
              resultText = `${inn3.battingTeam} won by ${margin} run${margin === 1 ? "" : "s"}`;
            }
          }
        }
      }
    }
  }

  return {
    matchId: match.id,
    cycleId: match.currentCycle,
    currentInnings,
    currentOver: Math.min(currentOver, match.oversLimit),
    activeOverStarted,
    target,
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
