import type { BallEvent, MatchScorecard } from "@/lib/cricket/types";
import { getRepository } from "@/lib/db";
import { getWsHub } from "@/lib/ws/hub";
import {
  getGeminiClient,
  getGeminiModel,
  handleGeminiError,
  tryAcquireGeminiSlot,
  withGeminiTimeout,
} from "./gemini";

function fallbackCommentary(ball: BallEvent, scorecard: MatchScorecard): string {
  const inn = scorecard.innings.find((i) => i.innings === ball.innings);
  const pick = (options: string[]) => options[ball.seq % options.length];

  if (ball.isWicket) {
    const outName = ball.dismissedPlayer || ball.batsman;
    const dismissal = ball.wicketType || "out";
    return pick([
      `OUT! ${ball.bowler} strikes — ${outName} departs (${dismissal}).`,
      `WICKET! Breakthrough for ${ball.bowler}, ${outName} is ${dismissal}!`,
      `Gone! ${outName} falls ${dismissal} off ${ball.bowler}${inn ? ` (${inn.runs}/${inn.wickets})` : ""}.`,
    ]);
  }
  if (ball.extrasType === "wide") {
    return `${ball.bowler} drifts down the leg side, wide called (${ball.totalRuns} extra${ball.totalRuns > 1 ? "s" : ""}).`;
  }
  if (ball.extrasType === "noball") {
    return `No-ball! ${ball.bowler} oversteps, ${ball.totalRuns} run${ball.totalRuns > 1 ? "s" : ""} added.`;
  }
  if (ball.runsBat === 6) {
    return pick([
      `SIX! ${ball.batsman} launches ${ball.bowler} deep into the stands!`,
      `Clean strike by ${ball.batsman}, sails over the ropes off ${ball.bowler}!`,
      `Maximum! ${ball.batsman} gets underneath it and sends ${ball.bowler} for six.`,
    ]);
  }
  if (ball.runsBat === 4) {
    return pick([
      `FOUR! ${ball.batsman} finds the gap cleanly off ${ball.bowler}.`,
      `Crisp boundary! ${ball.batsman} punches ${ball.bowler} to the fence.`,
      `Cracking shot by ${ball.batsman} — races away for four.`,
    ]);
  }
  if (ball.totalRuns === 0) {
    return pick([
      `Good length from ${ball.bowler}, ${ball.batsman} defends solidly. No run.`,
      `Tight line by ${ball.bowler}, ${ball.batsman} lets it go cleanly.`,
      `Beat the edge! Sharp delivery from ${ball.bowler} to ${ball.batsman}.`,
    ]);
  }
  if (ball.totalRuns === 1) {
    return pick([
      `${ball.batsman} nudges ${ball.bowler} into the gap for a quick single.`,
      `Tucked away by ${ball.batsman} for one, rotates strike.`,
      `${ball.batsman} pushes ${ball.bowler} to mid-on for a single.`,
    ]);
  }
  return `${ball.batsman} places ${ball.bowler} nicely for ${ball.totalRuns} runs.`;
}

export async function generateAndPublishCommentary(
  ball: BallEvent,
  scorecard: MatchScorecard
): Promise<void> {
  const inn = scorecard.innings.find((i) => i.innings === ball.innings);
  const ai = getGeminiClient();

  let commentary = fallbackCommentary(ball, scorecard);

  // Only spend Gemini quota on key moments (wickets, boundaries, end of over);
  // routine deliveries use fast deterministic commentary templates.
  const isKeyBall =
    ball.isWicket ||
    ball.runsBat >= 4 ||
    ball.ballInOver === 6;

  if (ai && isKeyBall && tryAcquireGeminiSlot("background")) {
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

      const response = await withGeminiTimeout(10_000, (abortSignal) =>
        ai.models.generateContent({
          model: getGeminiModel(),
          contents: `You are a live cricket commentator. Write ONE energetic commentary sentence (max 22 words) describing ONLY this current ball using ONLY the JSON facts below. Never invent any stats, players, or predictions.\nFacts: ${JSON.stringify(factPayload)}`,
          config: {
            temperature: 0.2,
            maxOutputTokens: 64,
            abortSignal,
          },
        })
      );

      const generated = response.text?.trim().replace(/\s+/g, " ");
      if (generated && generated.length > 5 && generated.length <= 240) {
        commentary = generated;
      }
    } catch (err) {
      handleGeminiError("Commentary", err);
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
