import type { BallEvent, MatchScorecard } from "@/lib/cricket/types";
import { getRepository } from "@/lib/db";
import { getWsHub } from "@/lib/ws/hub";
import { getGeminiClient, getGeminiModel } from "./gemini";

function fallbackCommentary(ball: BallEvent, scorecard: MatchScorecard): string {
  const inn = scorecard.innings.find((i) => i.innings === ball.innings);
  const scoreTag = inn ? `(${ball.battingTeam} ${inn.runs}/${inn.wickets})` : "";
  const ballLabel = `${ball.over - 1}.${ball.ballInOver}`;

  if (ball.isWicket) {
    return `${ballLabel}: WICKET! ${ball.bowler} dismisses ${ball.dismissedPlayer || ball.batsman} (${ball.wicketType || "out"})! ${scoreTag}`.trim();
  }
  if (ball.extrasType === "wide") {
    return `${ballLabel}: Wide ball from ${ball.bowler}, ${ball.totalRuns} extra run${ball.totalRuns > 1 ? "s" : ""} added ${scoreTag}`.trim();
  }
  if (ball.extrasType === "noball") {
    return `${ballLabel}: No-ball by ${ball.bowler}! ${ball.totalRuns} run${ball.totalRuns > 1 ? "s" : ""} to the total ${scoreTag}`.trim();
  }
  if (ball.runsBat === 6) {
    return `${ballLabel}: MAXIMUM! ${ball.batsman} launches ${ball.bowler} for a huge six! ${scoreTag}`.trim();
  }
  if (ball.runsBat === 4) {
    return `${ballLabel}: FOUR! Crisp boundary by ${ball.batsman} off ${ball.bowler} ${scoreTag}`.trim();
  }
  if (ball.totalRuns === 0) {
    return `${ballLabel}: Dot ball — tight delivery from ${ball.bowler} to ${ball.batsman} ${scoreTag}`.trim();
  }
  return `${ballLabel}: ${ball.batsman} works ${ball.bowler} for ${ball.totalRuns} run${ball.totalRuns > 1 ? "s" : ""} ${scoreTag}`.trim();
}

export async function generateAndPublishCommentary(
  ball: BallEvent,
  scorecard: MatchScorecard
): Promise<void> {
  const inn = scorecard.innings.find((i) => i.innings === ball.innings);
  const ai = getGeminiClient();

  let commentary = fallbackCommentary(ball, scorecard);

  if (ai) {
    try {
      const factPayload = {
        delivery: `${ball.over - 1}.${ball.ballInOver}`,
        innings: ball.innings,
        battingTeam: ball.battingTeam,
        batsman: ball.batsman,
        bowler: ball.bowler,
        runsBat: ball.runsBat,
        extrasType: ball.extrasType,
        extrasRuns: ball.extrasRuns,
        totalRuns: ball.totalRuns,
        isWicket: ball.isWicket,
        wicketType: ball.wicketType,
        teamScore: inn ? `${inn.runs}/${inn.wickets} in ${inn.overs} ov` : null,
      };

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3500);

      const response = await ai.models.generateContent({
        model: getGeminiModel(),
        contents: `You are a live cricket commentator. Write ONE energetic commentary sentence (max 22 words) describing ONLY this ball using ONLY the facts below. Never invent any stats or player events not in the JSON.\nFacts: ${JSON.stringify(factPayload)}`,
        config: {
          temperature: 0.4,
          abortSignal: controller.signal,
        },
      });
      clearTimeout(timeout);

      const generated = response.text?.trim().replace(/\s+/g, " ");
      if (generated && generated.length > 5 && generated.length <= 240) {
        commentary = generated;
      }
    } catch {
      // Keep deterministic fallback so live commentary never fails or blocks
    }
  }

  const repo = getRepository();
  await repo.updateBallCommentary(ball.id, commentary);
  await getWsHub().publishEvent(ball.matchId, {
    type: "commentary",
    matchId: ball.matchId,
    seq: ball.seq,
    ballId: ball.id,
    commentary,
  });
}
