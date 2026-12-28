import {
  computeInningsExtrasAndFoW,
  computeScorecard,
} from "@/lib/cricket/engine";
import type { BallEvent, MatchInfo, MatchScorecard } from "@/lib/cricket/types";

export interface GroundedMatchFacts {
  match: {
    id: string;
    title: string;
    venue: string | null;
    oversLimit: number;
    status: string;
    currentInnings: number;
    currentOver: number;
    currentScore: string | null;
    currentOvers: string | null;
    currentRunRate: number | null;
    currentStriker: string | null;
    currentNonStriker: string | null;
    currentBowler: string | null;
    target: number | null;
    requiredRuns: number | null;
    ballsRemaining: number | null;
    requiredRunRate: number | null;
    resultText: string | null;
  };
  innings: Array<{
    innings: number;
    battingTeam: string;
    bowlingTeam: string;
    score: string;
    overs: string;
    runRate: number;
    extras: number;
    fours: number;
    sixes: number;
    fallOfWickets: string[];
    batting: Array<{
      name: string;
      runs: number;
      balls: number;
      fours: number;
      sixes: number;
      strikeRate: number;
      out: boolean;
      dismissal: string | null;
    }>;
    bowling: Array<{
      name: string;
      overs: string;
      runsConceded: number;
      wickets: number;
      economy: number;
    }>;
  }>;
  leaders: {
    topScorers: Array<{
      name: string;
      team: string;
      runs: number;
      balls: number;
      strikeRate: number;
    }>;
    topWicketTakers: Array<{
      name: string;
      team: string;
      wickets: number;
      runsConceded: number;
      economy: number;
    }>;
    bestEconomy: Array<{
      name: string;
      team: string;
      overs: string;
      economy: number;
      wickets: number;
      runsConceded: number;
    }>;
  };
  overRuns: Array<{ innings: number; over: number; runs: number; wickets: number }>;
  recentBalls: Array<{
    seq: number;
    innings: number;
    delivery: string;
    batsman: string;
    bowler: string;
    totalRuns: number;
    extrasType: string;
    isWicket: boolean;
    wicketType: string | null;
  }>;
}

export function buildMatchFactContext(
  match: MatchInfo,
  balls: BallEvent[],
  scorecard?: MatchScorecard
): GroundedMatchFacts {
  const sc = scorecard || computeScorecard(match, balls);

  const allBatters: GroundedMatchFacts["leaders"]["topScorers"] = [];
  const allBowlers: GroundedMatchFacts["leaders"]["topWicketTakers"] = [];
  const allEconBowlers: GroundedMatchFacts["leaders"]["bestEconomy"] = [];

  const overMap = new Map<
    string,
    { innings: number; over: number; runs: number; wickets: number }
  >();
  for (const b of balls) {
    if (b.cycleId !== match.currentCycle) continue;
    const key = `${b.innings}:${b.over}`;
    const entry = overMap.get(key) || {
      innings: b.innings,
      over: b.over,
      runs: 0,
      wickets: 0,
    };
    entry.runs += b.totalRuns;
    if (b.isWicket) entry.wickets += 1;
    overMap.set(key, entry);
  }

  const mappedInnings = sc.innings.map((inn) => {
    const innBalls = balls.filter(
      (b) => b.cycleId === match.currentCycle && b.innings === inn.innings
    );
    const details = computeInningsExtrasAndFoW(innBalls);

    for (const b of inn.batting) {
      allBatters.push({
        name: b.name,
        team: inn.battingTeam,
        runs: b.runs,
        balls: b.balls,
        strikeRate: b.strikeRate,
      });
    }
    for (const bw of inn.bowling) {
      allBowlers.push({
        name: bw.name,
        team: inn.bowlingTeam,
        wickets: bw.wickets,
        runsConceded: bw.runsConceded,
        economy: bw.economy,
      });
      if (bw.legalBalls > 0) {
        allEconBowlers.push({
          name: bw.name,
          team: inn.bowlingTeam,
          overs: bw.overs,
          economy: bw.economy,
          wickets: bw.wickets,
          runsConceded: bw.runsConceded,
        });
      }
    }

    return {
      innings: inn.innings,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      score: `${inn.runs}/${inn.wickets}`,
      overs: inn.overs,
      runRate: inn.runRate,
      extras: inn.extras,
      fours: details.fours,
      sixes: details.sixes,
      fallOfWickets: details.fallOfWickets,
      batting: inn.batting.map((b) => ({
        name: b.name,
        runs: b.runs,
        balls: b.balls,
        fours: b.fours,
        sixes: b.sixes,
        strikeRate: b.strikeRate,
        out: b.isOut,
        dismissal: b.dismissal,
      })),
      bowling: inn.bowling.map((bw) => ({
        name: bw.name,
        overs: bw.overs,
        runsConceded: bw.runsConceded,
        wickets: bw.wickets,
        economy: bw.economy,
      })),
    };
  });

  allBatters.sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  allBowlers.sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  );
  allEconBowlers.sort(
    (a, b) => a.economy - b.economy || b.wickets - a.wickets
  );

  const activeInn =
    sc.innings.find((i) => i.innings === sc.currentInnings) ||
    sc.innings[sc.innings.length - 1];

  return {
    match: {
      id: match.id,
      title: match.title,
      venue: match.venue,
      oversLimit: match.oversLimit,
      status: match.status,
      currentInnings: sc.currentInnings,
      currentOver: sc.currentOver,
      currentScore: activeInn
        ? `${activeInn.battingTeam} ${activeInn.runs}/${activeInn.wickets}`
        : null,
      currentOvers: activeInn ? activeInn.overs : null,
      currentRunRate: activeInn ? activeInn.runRate : null,
      currentStriker: sc.currentStriker,
      currentNonStriker: sc.currentNonStriker,
      currentBowler: sc.currentBowler,
      target: sc.target,
      requiredRuns: sc.requiredRuns,
      ballsRemaining: sc.ballsRemaining,
      requiredRunRate: sc.requiredRunRate,
      resultText: sc.resultText,
    },
    innings: mappedInnings,
    leaders: {
      topScorers: allBatters.slice(0, 5),
      topWicketTakers: allBowlers.slice(0, 5),
      bestEconomy: allEconBowlers.slice(0, 3),
    },
    overRuns: Array.from(overMap.values()).sort(
      (a, b) => a.innings - b.innings || a.over - b.over
    ),
    recentBalls: balls.slice(-12).map((b) => ({
      seq: b.seq,
      innings: b.innings,
      delivery: `${b.over - 1}.${b.ballInOver}`,
      batsman: b.batsman,
      bowler: b.bowler,
      totalRuns: b.totalRuns,
      extrasType: b.extrasType,
      isWicket: b.isWicket,
      wicketType: b.wicketType,
    })),
  };
}

const PREDICTIVE_OR_EXTERNAL_PATTERNS: RegExp[] = [
  /\b(who\s+will\s+win|going\s+to\s+win|likely\s+to\s+win|chances?\s+of\s+winning|win\s+probability|odds)\b/i,
  /\b(predict|prediction|project|projected|forecast|estimate|guess|bet)\b/i,
  /\b(final\s+score|end\s+up\s+scoring|will\s+\w+\s+score|how\s+many\s+runs\s+will|next\s+over)\b/i,
  /\b(weather|rain|temperature|salary|net\s+worth|age|born|birth|wife|husband|career\s+runs|world\s+cup|ipl|ticket)\b/i,
];

export function isPredictiveOrExternalQuestion(question: string): boolean {
  return PREDICTIVE_OR_EXTERNAL_PATTERNS.some((re) => re.test(question));
}

const AMBIGUOUS_SURNAMES = new Set([
  "head",
  "root",
  "wood",
  "salt",
  "king",
  "hope",
  "marsh",
  "wade",
  "chase",
  "green",
  "smith",
  "khan",
  "deep",
]);

function matchesPlayerQuery(q: string, fullName: string): boolean {
  const full = fullName.toLowerCase();
  if (q.includes(full)) return true;
  const parts = full.split(/\s+/);
  const last = parts[parts.length - 1];
  if (!last || last.length < 4 || AMBIGUOUS_SURNAMES.has(last)) return false;
  const escaped = last.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`\\b${escaped}\\b`, "i").test(q);
}

/**
 * Deterministic internal query solver: answers common match statistics questions
 * directly from computed match facts in 0 AI tokens. Returns null only for complex
 * open-ended questions that benefit from LLM phrasing.
 */
export function solveMatchQuestionLocally(
  question: string,
  facts: GroundedMatchFacts
): string | null {
  const q = question.toLowerCase().trim();

  if (facts.recentBalls.length === 0) {
    return "Play has not started yet in this match, so statistics are not available yet.";
  }

  if (isPredictiveOrExternalQuestion(q)) {
    return "I cannot answer or predict that — I only report verified current stats from what has happened in this match so far.";
  }

  if (
    q.includes("who is batting") ||
    q.includes("at the crease") ||
    q.includes("on strike") ||
    q.includes("current batter") ||
    q.includes("current batsman") ||
    q.includes("batters")
  ) {
    if (!facts.match.currentStriker) {
      return "No batters are currently at the crease.";
    }
    return `Currently batting: ${facts.match.currentStriker} (on strike)${
      facts.match.currentNonStriker
        ? ` and ${facts.match.currentNonStriker}`
        : ""
    }.`;
  }

  if (q.includes("who is bowling") || q.includes("current bowler")) {
    return facts.match.currentBowler
      ? `Currently bowling: ${facts.match.currentBowler}.`
      : "No active bowler is recorded yet.";
  }

  if (
    q.includes("top scorer") ||
    q.includes("highest run") ||
    q.includes("most runs") ||
    q.includes("leading scorer")
  ) {
    const top = facts.leaders.topScorers[0];
    if (!top) {
      return "I cannot determine a top scorer because no batting records exist yet.";
    }
    return `The top scorer is ${top.name} (${top.team}) with ${top.runs} runs off ${top.balls} balls (SR ${top.strikeRate}).`;
  }

  if (
    q.includes("most wicket") ||
    q.includes("top bowler") ||
    q.includes("top wicket") ||
    q.includes("best bowler") ||
    q.includes("leading wicket")
  ) {
    const top = facts.leaders.topWicketTakers[0];
    if (!top || top.wickets === 0) {
      return "No wickets have fallen yet in this match.";
    }
    return `The leading wicket-taker is ${top.name} (${top.team}) with ${top.wickets} wicket${top.wickets === 1 ? "" : "s"} for ${top.runsConceded} runs (Econ ${top.economy}).`;
  }

  if (q.includes("best economy") || q.includes("most economical")) {
    const top = facts.leaders.bestEconomy[0];
    if (!top) return "No bowling economy figures are recorded yet.";
    return `Most economical bowler: ${top.name} (${top.team}) with Econ ${top.economy} (${top.wickets}/${top.runsConceded} in ${top.overs} overs).`;
  }

  if (q.includes("highest strike rate") || q.includes("best strike rate")) {
    const battersWithBalls = facts.leaders.topScorers.filter(
      (b) => b.balls > 0
    );
    const best = [...battersWithBalls].sort(
      (a, b) => b.strikeRate - a.strikeRate || b.runs - a.runs
    )[0];
    if (!best) return "No batting strike rates are recorded yet.";
    return `Highest strike rate among top batters: ${best.name} (${best.team}) at SR ${best.strikeRate} (${best.runs} off ${best.balls} balls).`;
  }

  if (q.includes("fall of wicket") || q.includes("wickets fell")) {
    const lines = facts.innings
      .filter((i) => i.fallOfWickets.length > 0)
      .map((i) => `${i.battingTeam}: ${i.fallOfWickets.join(", ")}`);
    return lines.length > 0
      ? `Fall of wickets — ${lines.join(" | ")}.`
      : "No wickets have fallen yet in this match.";
  }

  if (
    q.includes("boundary") ||
    q.includes("boundaries") ||
    q.includes("fours") ||
    q.includes("sixes") ||
    q.includes("extras")
  ) {
    const parts = facts.innings.map(
      (i) =>
        `${i.battingTeam}: ${i.fours} fours, ${i.sixes} sixes, ${i.extras} extras`
    );
    return `${parts.join(" | ")}.`;
  }

  const overMatch = q.match(/\bover\s+(\d+)\b/);
  if (overMatch) {
    const overNum = Number(overMatch[1]);
    const matching = facts.overRuns.filter((o) => o.over === overNum);
    if (matching.length > 0) {
      return matching
        .map(
          (o) =>
            `Innings ${o.innings}, Over ${o.over}: ${o.runs} run${o.runs === 1 ? "" : "s"}${
              o.wickets > 0 ? `, ${o.wickets} wicket(s)` : ""
            }`
        )
        .join(" | ");
    }
  }

  if (
    q.includes("score") ||
    q.includes("run rate") ||
    q.includes("crr") ||
    q.includes("rrr") ||
    q.includes("target") ||
    q.includes("need")
  ) {
    const summary = facts.innings
      .map(
        (inn) =>
          `${inn.battingTeam}: ${inn.score} (${inn.overs} ov, RR ${inn.runRate})`
      )
      .join(" | ");
    const targetNote =
      facts.match.target !== null
        ? ` Target: ${facts.match.target}${
            facts.match.requiredRuns !== null &&
            facts.match.ballsRemaining !== null
              ? ` (need ${facts.match.requiredRuns} off ${facts.match.ballsRemaining} balls${
                  facts.match.requiredRunRate !== null
                    ? `, RRR ${facts.match.requiredRunRate}`
                    : ""
                })`
              : ""
          }.`
        : "";
    const resultNote = facts.match.resultText
      ? ` ${facts.match.resultText}`
      : "";
    return `${summary}.${targetNote}${resultNote}`.trim();
  }

  if (q.includes("last ball") || q.includes("latest ball")) {
    const last = facts.recentBalls[facts.recentBalls.length - 1];
    return `Last ball (${last.delivery}): ${last.bowler} to ${last.batsman}, ${last.totalRuns} run(s)${
      last.isWicket ? ` and a WICKET (${last.wicketType})` : ""
    }.`;
  }

  if (q.includes("venue") || q.includes("stadium") || q.includes("where")) {
    return facts.match.venue
      ? `This match is being played at ${facts.match.venue}.`
      : "The venue is not listed for this match.";
  }

  // Player-specific stats lookup (full name or unambiguous surname)
  for (const inn of facts.innings) {
    for (const bat of inn.batting) {
      if (matchesPlayerQuery(q, bat.name)) {
        return `${bat.name} (${inn.battingTeam}): ${bat.runs} runs off ${bat.balls} balls (${bat.fours}x4, ${bat.sixes}x6, SR ${bat.strikeRate})${
          bat.out ? `, ${bat.dismissal}` : ", not out"
        }.`;
      }
    }
    for (const bowl of inn.bowling) {
      if (matchesPlayerQuery(q, bowl.name)) {
        return `${bowl.name} (${inn.bowlingTeam}): ${bowl.wickets}/${bowl.runsConceded} in ${bowl.overs} overs (Econ ${bowl.economy}).`;
      }
    }
  }

  return null;
}

export function deterministicFallbackAnswer(
  question: string,
  facts: GroundedMatchFacts
): string {
  return (
    solveMatchQuestionLocally(question, facts) ||
    "I cannot answer that from this match's live stats. Try asking about the current score, run rate, top scorer, top wicket-taker, target, or a specific player's stats."
  );
}

/**
 * Produces a compact token-minimal representation of match facts for Gemini,
 * cutting prompt token usage by ~65-75% compared to raw full JSON serialization.
 */
export function formatCompactFactsForPrompt(
  facts: GroundedMatchFacts
): string {
  const compact = {
    m: `${facts.match.title} (${facts.match.status}, ${facts.match.venue ?? "N/A"})`,
    now: `${facts.match.currentScore ?? "0/0"} (${facts.match.currentOvers ?? "0.0"} ov, RR ${facts.match.currentRunRate ?? 0})`,
    crease: [
      facts.match.currentStriker,
      facts.match.currentNonStriker,
      facts.match.currentBowler ? `bowl:${facts.match.currentBowler}` : null,
    ].filter(Boolean),
    tgt: facts.match.target,
    res: facts.match.resultText,
    inn: facts.innings.map((i) => ({
      i: i.innings,
      bat: `${i.battingTeam} ${i.score} (${i.overs})`,
      b: i.batting.map((x) => `${x.name}:${x.runs}(${x.balls})${x.out ? "" : "*"}`),
      w: i.bowling.map((x) => `${x.name}:${x.wickets}/${x.runsConceded}(${x.overs})`),
    })),
    last: facts.recentBalls
      .slice(-4)
      .map((b) => `${b.delivery} ${b.bowler}->${b.batsman}:${b.totalRuns}${b.isWicket ? "W" : ""}`),
  };
  return JSON.stringify(compact);
}
