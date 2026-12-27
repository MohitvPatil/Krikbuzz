import { computeScorecard } from "@/lib/cricket/engine";
import type { BallEvent, MatchInfo, MatchScorecard } from "@/lib/cricket/types";
import {
  getGeminiClient,
  getGeminiModel,
  handleGeminiError,
  tryAcquireGeminiSlot,
  withGeminiTimeout,
} from "./gemini";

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
    topScorers: Array<{ name: string; team: string; runs: number; balls: number }>;
    topWicketTakers: Array<{ name: string; team: string; wickets: number; runsConceded: number }>;
  };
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

  const allBatters: Array<{
    name: string;
    team: string;
    runs: number;
    balls: number;
  }> = [];
  const allBowlers: Array<{
    name: string;
    team: string;
    wickets: number;
    runsConceded: number;
  }> = [];

  for (const inn of sc.innings) {
    for (const b of inn.batting) {
      allBatters.push({
        name: b.name,
        team: inn.battingTeam,
        runs: b.runs,
        balls: b.balls,
      });
    }
    for (const bw of inn.bowling) {
      allBowlers.push({
        name: bw.name,
        team: inn.bowlingTeam,
        wickets: bw.wickets,
        runsConceded: bw.runsConceded,
      });
    }
  }

  allBatters.sort((a, b) => b.runs - a.runs || a.balls - b.balls);
  allBowlers.sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded);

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
    innings: sc.innings.map((inn) => ({
      innings: inn.innings,
      battingTeam: inn.battingTeam,
      bowlingTeam: inn.bowlingTeam,
      score: `${inn.runs}/${inn.wickets}`,
      overs: inn.overs,
      runRate: inn.runRate,
      extras: inn.extras,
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
    })),
    leaders: {
      topScorers: allBatters.slice(0, 5),
      topWicketTakers: allBowlers.slice(0, 5),
    },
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
  /\b(predict|prediction|project|projected|forecast|estimate|guess|bet|odds)\b/i,
  /\b(final\s+score|end\s+up\s+scoring|will\s+\w+\s+score|how\s+many\s+runs\s+will|next\s+over)\b/i,
  /\b(weather|rain|temperature|salary|net\s+worth|age|born|birth|wife|husband|career\s+runs|world\s+cup|ipl|ticket)\b/i,
];

function isPredictiveOrExternal(question: string): boolean {
  return PREDICTIVE_OR_EXTERNAL_PATTERNS.some((re) => re.test(question));
}

function deterministicFallbackAnswer(
  question: string,
  facts: GroundedMatchFacts
): string {
  const q = question.toLowerCase();

  if (facts.recentBalls.length === 0) {
    return "Play has not started yet in this match, so statistics are not available yet.";
  }

  if (isPredictiveOrExternal(q)) {
    return "I cannot answer or predict that — I only report verified current stats from what has happened in this match so far.";
  }

  if (
    q.includes("who is batting") ||
    q.includes("at the crease") ||
    q.includes("on strike") ||
    q.includes("current batter") ||
    q.includes("current batsman")
  ) {
    if (!facts.match.currentStriker) {
      return "No batters are currently at the crease.";
    }
    return `Currently batting: ${facts.match.currentStriker} (on strike)${
      facts.match.currentNonStriker ? ` and ${facts.match.currentNonStriker}` : ""
    }.`;
  }

  if (q.includes("who is bowling") || q.includes("current bowler")) {
    return facts.match.currentBowler
      ? `Currently bowling: ${facts.match.currentBowler}.`
      : "No active bowler is recorded yet.";
  }

  if (q.includes("top scorer") || q.includes("highest run") || q.includes("most runs")) {
    const top = facts.leaders.topScorers[0];
    if (!top) {
      return "I cannot determine a top scorer because no batting records exist yet.";
    }
    return `The top scorer is ${top.name} (${top.team}) with ${top.runs} runs off ${top.balls} balls.`;
  }

  if (
    q.includes("most wicket") ||
    q.includes("top bowler") ||
    q.includes("top wicket") ||
    q.includes("best bowler")
  ) {
    const top = facts.leaders.topWicketTakers[0];
    if (!top || top.wickets === 0) {
      return "No wickets have fallen yet in this match.";
    }
    return `The leading wicket-taker is ${top.name} (${top.team}) with ${top.wickets} wicket${top.wickets === 1 ? "" : "s"} for ${top.runsConceded} runs.`;
  }

  if (q.includes("score") || q.includes("run rate") || q.includes("over") || q.includes("target")) {
    const summary = facts.innings
      .map(
        (inn) =>
          `${inn.battingTeam}: ${inn.score} (${inn.overs} ov, RR ${inn.runRate})`
      )
      .join(" | ");
    const targetNote =
      facts.match.target !== null
        ? ` Target: ${facts.match.target}.`
        : "";
    const resultNote = facts.match.resultText ? ` ${facts.match.resultText}` : "";
    return `${summary}.${targetNote}${resultNote}`.trim();
  }

  if (q.includes("last ball") || q.includes("latest ball")) {
    const last = facts.recentBalls[facts.recentBalls.length - 1];
    return `Last ball (${last.delivery}): ${last.bowler} to ${last.batsman}, ${last.totalRuns} run(s)${last.isWicket ? ` and a WICKET (${last.wicketType})` : ""}.`;
  }

  if (q.includes("venue") || q.includes("where")) {
    return facts.match.venue
      ? `This match is being played at ${facts.match.venue}.`
      : "The venue is not listed for this match.";
  }

  // Check if question mentions a specific batter or bowler in stored stats
  for (const inn of facts.innings) {
    for (const bat of inn.batting) {
      if (q.includes(bat.name.toLowerCase())) {
        return `${bat.name} (${inn.battingTeam}): ${bat.runs} runs off ${bat.balls} balls (${bat.fours}x4, ${bat.sixes}x6, SR ${bat.strikeRate})${bat.out ? `, ${bat.dismissal}` : ", not out"}.`;
      }
    }
    for (const bowl of inn.bowling) {
      if (q.includes(bowl.name.toLowerCase())) {
        return `${bowl.name} (${inn.bowlingTeam}): ${bowl.wickets}/${bowl.runsConceded} in ${bowl.overs} overs (Econ ${bowl.economy}).`;
      }
    }
  }

  return "I cannot answer that from this match's live stats. Try asking about the current score, run rate, top scorer, top wicket-taker, target, or a specific player's stats.";
}

const globalForAskCache = globalThis as unknown as {
  __krikbuzzAskCache?: Map<string, string>;
};

function getAskCache(): Map<string, string> {
  if (!globalForAskCache.__krikbuzzAskCache) {
    globalForAskCache.__krikbuzzAskCache = new Map();
  }
  return globalForAskCache.__krikbuzzAskCache;
}

export async function answerMatchQuestion(
  question: string,
  match: MatchInfo,
  balls: BallEvent[]
): Promise<string> {
  const facts = buildMatchFactContext(match, balls);

  if (balls.length === 0) {
    return "Play has not started yet in this match, so there is no match data to query yet.";
  }

  if (isPredictiveOrExternal(question)) {
    return "I cannot answer or predict that — I only report verified current stats from what has happened in this match so far.";
  }

  const latestSeq = balls[balls.length - 1]?.seq ?? match.lastSeq;
  const cacheKey = `${match.id}:${match.currentCycle}:${latestSeq}:${question
    .trim()
    .toLowerCase()}`;
  const cache = getAskCache();
  const cached = cache.get(cacheKey);
  if (cached) {
    return cached;
  }

  const ai = getGeminiClient();
  if (!ai || !tryAcquireGeminiSlot("interactive")) {
    return deterministicFallbackAnswer(question, facts);
  }

  try {
    const response = await withGeminiTimeout(12_000, (abortSignal) =>
      ai.models.generateContent({
        model: getGeminiModel(),
        contents: `You are Krikbuzz Live's strictly factual current-match assistant.
RULES:
1. Answer ONLY using the CURRENT MATCH FACTS JSON below.
2. NEVER invent, guess, project, or predict anything — NO win predictions, NO projected/final scores, NO future over estimates, NO external player records or weather/trivia.
3. State ONLY current figures literally present in the JSON (runs, wickets, overs, strike rates, economy rates, current batters/bowler, target, required rate, recent deliveries).
4. If the question asks for a prediction, opinion, or anything not present in the CURRENT MATCH FACTS JSON, reply ONLY with: "I cannot answer that from the current live match stats."
5. Keep the answer concise (1-3 sentences) and cite exact numbers from the JSON.

CURRENT MATCH FACTS:
${JSON.stringify(facts)}

USER QUESTION:
${JSON.stringify(question)}`,
        config: {
          temperature: 0,
          maxOutputTokens: 200,
          abortSignal,
        },
      })
    );

    const text = response.text?.trim();
    if (!text) {
      return deterministicFallbackAnswer(question, facts);
    }
    if (cache.size >= 100) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey !== undefined) cache.delete(oldestKey);
    }
    cache.set(cacheKey, text);
    return text;
  } catch (err) {
    handleGeminiError("Ask the Match", err);
    return deterministicFallbackAnswer(question, facts);
  }
}
