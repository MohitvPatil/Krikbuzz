import { computeScorecard } from "@/lib/cricket/engine";
import type { BallEvent, MatchInfo, MatchScorecard } from "@/lib/cricket/types";
import { getGeminiClient, getGeminiModel } from "./gemini";

export interface GroundedMatchFacts {
  match: {
    id: string;
    title: string;
    venue: string | null;
    oversLimit: number;
    status: string;
    target: number | null;
    requiredRuns: number | null;
    ballsRemaining: number | null;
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

  return {
    match: {
      id: match.id,
      title: match.title,
      venue: match.venue,
      oversLimit: match.oversLimit,
      status: match.status,
      target: sc.target,
      requiredRuns: sc.requiredRuns,
      ballsRemaining: sc.ballsRemaining,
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

function deterministicFallbackAnswer(
  question: string,
  facts: GroundedMatchFacts
): string {
  const q = question.toLowerCase();

  if (facts.recentBalls.length === 0) {
    return "No deliveries have been bowled yet in the current match cycle, so match statistics are not available yet.";
  }

  if (
    q.includes("salary") ||
    q.includes("weather") ||
    q.includes("rain") ||
    q.includes("ticket") ||
    q.includes("who will win") ||
    q.includes("predict") ||
    q.includes("net worth") ||
    q.includes("age") ||
    q.includes("birth") ||
    q.includes("world cup")
  ) {
    return "I cannot answer that from the stored match data. I only have live ball-by-ball and scorecard statistics for this match.";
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
      return "No wickets have fallen yet in the stored match data.";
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
      : "The venue is not recorded in the stored match data.";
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

  return "I cannot answer that from the stored match data. Try asking about the current score, run rate, top scorer, top wicket-taker, target, or a specific player's stats.";
}

export async function answerMatchQuestion(
  question: string,
  match: MatchInfo,
  balls: BallEvent[]
): Promise<string> {
  const facts = buildMatchFactContext(match, balls);

  if (balls.length === 0) {
    return "No deliveries have been bowled yet in the current match cycle, so there is no match data to query yet.";
  }

  const ai = getGeminiClient();
  if (!ai) {
    return deterministicFallbackAnswer(question, facts);
  }

  try {
    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: `You are Krikbuzz Live's strictly factual match assistant.
RULES:
1. Answer ONLY using the JSON MATCH FACTS below.
2. NEVER invent, guess, or extrapolate any number, player, score, weather, salary, biography, future outcome, or external cricket trivia.
3. If the JSON MATCH FACTS do not contain enough information to answer the question, respond clearly: "I cannot answer that from the stored match data."
4. Keep the answer concise (1-3 sentences) and cite exact numbers from the JSON.

MATCH FACTS:
${JSON.stringify(facts)}

USER QUESTION:
${JSON.stringify(question)}`,
      config: {
        temperature: 0,
      },
    });

    const text = response.text?.trim();
    if (!text) {
      return deterministicFallbackAnswer(question, facts);
    }
    return text;
  } catch (err) {
    console.warn("[Ask the Match] Gemini error, falling back:", err);
    return deterministicFallbackAnswer(question, facts);
  }
}
