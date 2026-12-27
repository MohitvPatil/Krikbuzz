import type {
  BallEvent,
  InningsSummary,
  MatchInfo,
  MatchScorecard,
} from "@/lib/cricket/types";
import { getRepository } from "@/lib/db";
import { getWsHub } from "@/lib/ws/hub";
import {
  getGeminiClient,
  getGeminiModel,
  handleGeminiError,
  parseGeminiJson,
  tryAcquireGeminiSlot,
  withGeminiTimeout,
} from "./gemini";

function buildDeterministicHighlights(
  match: MatchInfo,
  inningsNum: number,
  scorecard: MatchScorecard,
  balls: BallEvent[]
): string[] {
  const inn = scorecard.innings.find((i) => i.innings === inningsNum);
  if (!inn) return [];

  const innBalls = balls.filter((b) => b.innings === inningsNum);
  const fours = innBalls.filter((b) => b.runsBat === 4).length;
  const sixes = innBalls.filter((b) => b.runsBat === 6).length;

  const topBat = [...inn.batting].sort((a, b) => b.runs - a.runs)[0];
  const topBowl = [...inn.bowling].sort(
    (a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded
  )[0];

  const highlights: string[] = [
    `${inn.battingTeam} posted ${inn.runs}/${inn.wickets} in ${inn.overs} overs at a run rate of ${inn.runRate}, striking ${fours} fours and ${sixes} sixes.`,
  ];

  if (topBat) {
    highlights.push(
      `${topBat.name} led the ${inn.battingTeam} innings with ${topBat.runs} runs off ${topBat.balls} balls (SR ${topBat.strikeRate}).`
    );
  } else {
    highlights.push(
      `${inn.battingTeam} finished the innings with ${inn.extras} extras conceded by ${inn.bowlingTeam}.`
    );
  }

  if (topBowl) {
    highlights.push(
      `${topBowl.name} spearheaded ${inn.bowlingTeam}'s attack with ${topBowl.wickets}/${topBowl.runsConceded} from ${topBowl.overs} overs.`
    );
  } else {
    highlights.push(`${match.title} moves to the next stage.`);
  }

  return highlights.slice(0, 3);
}

export async function generateAndPublishInningsSummary(
  match: MatchInfo,
  inningsNum: number,
  scorecard: MatchScorecard,
  balls: BallEvent[]
): Promise<void> {
  const inn = scorecard.innings.find((i) => i.innings === inningsNum);
  if (!inn) return;

  let highlights = buildDeterministicHighlights(
    match,
    inningsNum,
    scorecard,
    balls
  );

  const ai = getGeminiClient();
  if (ai && tryAcquireGeminiSlot("background")) {
    try {
      const stats = {
        innings: inningsNum,
        battingTeam: inn.battingTeam,
        bowlingTeam: inn.bowlingTeam,
        runs: inn.runs,
        wickets: inn.wickets,
        overs: inn.overs,
        runRate: inn.runRate,
        topBatters: [...inn.batting]
          .sort((a, b) => b.runs - a.runs)
          .slice(0, 3),
        topBowlers: [...inn.bowling]
          .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
          .slice(0, 3),
      };

      const response = await withGeminiTimeout(12_000, (abortSignal) =>
        ai.models.generateContent({
          model: getGeminiModel(),
          contents: `Generate exactly 3 concise cricket innings highlights (each <= 22 words) grounded ONLY in the JSON below. Return strictly JSON: {"highlights": ["...", "...", "..."]}.\nData: ${JSON.stringify(stats)}`,
          config: {
            responseMimeType: "application/json",
            temperature: 0.2,
            maxOutputTokens: 200,
            abortSignal,
          },
        })
      );

      const parsed = parseGeminiJson<{ highlights?: string[] }>(response.text);
      if (
        parsed &&
        Array.isArray(parsed.highlights) &&
        parsed.highlights.length === 3 &&
        parsed.highlights.every((h) => typeof h === "string" && h.trim().length > 0)
      ) {
        highlights = parsed.highlights.map((h) => h.trim());
      }
    } catch (err) {
      handleGeminiError("Innings Summary", err);
    }
  }

  const summary: InningsSummary = {
    matchId: match.id,
    cycleId: match.currentCycle,
    innings: inningsNum,
    battingTeam: inn.battingTeam,
    scoreText: `${inn.runs}/${inn.wickets} (${inn.overs} ov)`,
    highlights,
    createdAt: new Date().toISOString(),
  };

  await getRepository().saveInningsSummary(summary);
  await getWsHub().publishEvent(match.id, {
    type: "innings_summary",
    matchId: match.id,
    summary,
  });
}
