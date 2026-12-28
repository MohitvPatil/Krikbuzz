import type { BallEvent, MatchInfo } from "@/lib/cricket/types";
import {
  buildMatchFactContext,
  deterministicFallbackAnswer,
  formatCompactFactsForPrompt,
  isPredictiveOrExternalQuestion,
  solveMatchQuestionLocally,
} from "@/lib/cricket/stats-solver";
import {
  getGeminiClient,
  getGeminiModel,
  handleGeminiError,
  tryAcquireGeminiSlot,
  withGeminiTimeout,
} from "./gemini";

export { buildMatchFactContext, type GroundedMatchFacts } from "@/lib/cricket/stats-solver";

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
  if (balls.length === 0) {
    return "Play has not started yet in this match, so there is no match data to query yet.";
  }

  if (isPredictiveOrExternalQuestion(question)) {
    return "I cannot answer or predict that — I only report verified current stats from what has happened in this match so far.";
  }

  const facts = buildMatchFactContext(match, balls);

  // Resolve standard cricket queries via internal calculations in 0 AI tokens
  const localAnswer = solveMatchQuestionLocally(question, facts);
  if (localAnswer) {
    return localAnswer;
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
    const compactFacts = formatCompactFactsForPrompt(facts);
    const response = await withGeminiTimeout(12_000, (abortSignal) =>
      ai.models.generateContent({
        model: getGeminiModel(),
        contents: `Answer in 1-2 sentences using ONLY JSON facts below. Never predict/guess; if absent, reply "I cannot answer that from the current live match stats."
Facts:${compactFacts}
Q:${JSON.stringify(question)}`,
        config: {
          temperature: 0,
          maxOutputTokens: 120,
          abortSignal,
        },
      })
    );

    const text = response.text?.trim();
    if (!text) {
      return deterministicFallbackAnswer(question, facts);
    }
    if (cache.size >= 150) {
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
