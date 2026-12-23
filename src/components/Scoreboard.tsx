"use client";

import { getBallBadge } from "@/lib/cricket/ball-badge";
import type {
  BallEvent,
  InningsSummary,
  MatchInfo,
  MatchScorecard,
} from "@/lib/cricket/types";

interface ScoreboardProps {
  match: MatchInfo;
  scorecard: MatchScorecard | null;
  balls: BallEvent[];
}

export function Scoreboard({ match, scorecard, balls }: ScoreboardProps) {
  const activeInn =
    scorecard?.innings.find((i) => i.innings === scorecard.currentInnings) ||
    scorecard?.innings[scorecard.innings.length - 1];

  const strikerStats = activeInn?.batting.find(
    (b) => b.name === scorecard?.currentStriker
  );
  const nonStrikerStats = activeInn?.batting.find(
    (b) => b.name === scorecard?.currentNonStriker
  );
  const bowlerStats = activeInn?.bowling.find(
    (b) => b.name === scorecard?.currentBowler
  );

  const activeInnBalls = activeInn
    ? balls
        .filter((b) => b.innings === activeInn.innings)
        .sort((a, b) => a.seq - b.seq)
    : [];
  const latestOverNum =
    activeInnBalls.length > 0
      ? activeInnBalls[activeInnBalls.length - 1].over
      : null;
  const currentOverBalls =
    latestOverNum !== null
      ? activeInnBalls.filter((b) => b.over === latestOverNum)
      : [];

  return (
    <section
      aria-label="Live Match Scoreboard"
      aria-live="polite"
      className="rounded-md border border-gray-300 bg-white"
    >
      {/* Match title strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <div>
          <h2 className="text-sm font-bold text-gray-900 sm:text-base">
            {match.title}
          </h2>
          <p className="text-xs text-gray-500">
            {[
              match.format || "T20",
              match.format === "TEST"
                ? `${match.inningsLimit || 4} Innings`
                : `${match.oversLimit} Overs`,
              match.venue,
            ]
              .filter(Boolean)
              .join(" • ")}
          </p>
        </div>
        <span
          className={`rounded border px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide ${
            match.status === "live"
              ? "border-red-200 bg-red-50 text-red-700"
              : match.status === "completed"
                ? "border-gray-300 bg-gray-100 text-gray-700"
                : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          {match.status === "live"
            ? "Live"
            : match.status === "completed"
              ? "Result"
              : "Scheduled"}
        </span>
      </div>

      {/* Main score display */}
      <div className="px-4 py-3.5">
        {match.status === "upcoming" && balls.length === 0 ? (
          <div className="py-2">
            <p className="text-sm font-semibold text-gray-900">
              {match.teamA} vs {match.teamB} — Match yet to begin
            </p>
            <p className="mt-1 text-xs text-gray-600">
              {match.scheduledAt
                ? `Starts ${new Date(match.scheduledAt).toLocaleString(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  })}`
                : "Toss and playing XI updates ahead of the first ball."}
            </p>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {activeInn?.battingTeam || match.teamA} • Innings{" "}
                  {activeInn?.innings || 1}
                </p>
                <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                  <span className="text-3xl font-bold text-gray-900">
                    {activeInn
                      ? `${activeInn.runs}/${activeInn.wickets}`
                      : "0/0"}
                  </span>
                  <span className="text-base font-medium text-gray-600">
                    ({activeInn?.overs || "0.0"} ov)
                  </span>
                </div>
              </div>

              <div className="flex gap-5 text-right tabular-nums">
                <div>
                  <p className="text-[11px] font-medium uppercase text-gray-500">
                    CRR
                  </p>
                  <p className="text-sm font-bold text-gray-900">
                    {activeInn ? activeInn.runRate.toFixed(2) : "0.00"}
                  </p>
                </div>
                {scorecard?.target !== null &&
                  scorecard?.target !== undefined && (
                    <>
                      <div>
                        <p className="text-[11px] font-medium uppercase text-gray-500">
                          Target
                        </p>
                        <p className="text-sm font-bold text-gray-900">
                          {scorecard.target}
                        </p>
                      </div>
                      {scorecard.requiredRunRate !== null && (
                        <div>
                          <p className="text-[11px] font-medium uppercase text-gray-500">
                            RRR
                          </p>
                          <p className="text-sm font-bold text-red-700">
                            {scorecard.requiredRunRate.toFixed(2)}
                          </p>
                        </div>
                      )}
                    </>
                  )}
              </div>
            </div>

            {(scorecard?.resultText ||
              (scorecard?.requiredRuns !== null &&
                scorecard?.requiredRuns !== undefined &&
                scorecard.ballsRemaining !== null)) && (
              <p className="mt-2.5 text-xs font-semibold text-[#007a5e]">
                {scorecard.resultText
                  ? scorecard.resultText
                  : `${activeInn?.battingTeam} need ${scorecard.requiredRuns} runs in ${scorecard.ballsRemaining} balls`}
              </p>
            )}

            {/* Current crease & bowler compact table */}
            {(strikerStats || bowlerStats) && (
              <div className="mt-3 grid grid-cols-1 divide-y divide-gray-200 rounded border border-gray-200 bg-gray-50 text-xs sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <div className="p-2.5">
                  <table className="w-full text-left text-xs tabular-nums">
                    <thead>
                      <tr className="text-[11px] font-semibold uppercase text-gray-500">
                        <th className="pb-1 font-semibold">Batters</th>
                        <th className="pb-1 px-1.5 text-right font-semibold">
                          R
                        </th>
                        <th className="pb-1 px-1.5 text-right font-semibold">
                          B
                        </th>
                        <th className="pb-1 pl-1.5 text-right font-semibold">
                          SR
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-200/70">
                      {strikerStats && (
                        <tr className="font-semibold text-gray-900">
                          <td className="py-1 pr-2">{strikerStats.name}*</td>
                          <td className="px-1.5 text-right">
                            {strikerStats.runs}
                          </td>
                          <td className="px-1.5 text-right text-gray-700">
                            {strikerStats.balls}
                          </td>
                          <td className="pl-1.5 text-right text-gray-700">
                            {strikerStats.strikeRate.toFixed(1)}
                          </td>
                        </tr>
                      )}
                      {nonStrikerStats && (
                        <tr className="text-gray-700">
                          <td className="py-1 pr-2">{nonStrikerStats.name}</td>
                          <td className="px-1.5 text-right font-medium">
                            {nonStrikerStats.runs}
                          </td>
                          <td className="px-1.5 text-right">
                            {nonStrikerStats.balls}
                          </td>
                          <td className="pl-1.5 text-right">
                            {nonStrikerStats.strikeRate.toFixed(1)}
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>

                {bowlerStats && (
                  <div className="flex flex-col justify-between p-2.5">
                    <div>
                      <p className="mb-1 text-[11px] font-semibold uppercase text-gray-500">
                        Bowler
                      </p>
                      <div className="flex justify-between font-semibold text-gray-900 tabular-nums">
                        <span>{bowlerStats.name}</span>
                        <span>
                          {bowlerStats.wickets}-{bowlerStats.runsConceded} (
                          {bowlerStats.overs})
                        </span>
                      </div>
                    </div>

                    {/* Economy on left, current over delivery circles on right directly under bowler score */}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="shrink-0 text-gray-600 tabular-nums">
                        Econ {bowlerStats.economy.toFixed(2)}
                      </span>
                      {currentOverBalls.length > 0 && (
                        <div
                          className="ml-auto flex flex-wrap items-center justify-end gap-1"
                          aria-label="Current over deliveries"
                        >
                          {currentOverBalls.map((ball) => {
                            const badge = getBallBadge(ball);
                            return (
                              <span
                                key={ball.seq}
                                className={`flex h-6 min-w-6 items-center justify-center rounded-full border px-1 text-[10px] font-bold tabular-nums ${badge.classes}`}
                              >
                                {badge.label}
                              </span>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

export function FullScorecard({
  scorecard,
}: {
  scorecard: MatchScorecard | null;
}) {
  if (!scorecard || scorecard.innings.length === 0) {
    return (
      <section
        aria-label="Full Scorecard"
        className="rounded-md border border-gray-300 bg-white p-6 text-center text-sm text-gray-500"
      >
        Scorecard will appear once the match starts.
      </section>
    );
  }

  return (
    <section
      aria-label="Full Scorecard"
      className="rounded-md border border-gray-300 bg-white"
    >
      <div className="border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Full Scorecard
        </h3>
      </div>

      <div className="space-y-6 p-4">
        {scorecard.innings.map((inn) => (
          <div key={inn.innings} className="space-y-3">
            <div className="flex items-center justify-between border-b border-gray-200 pb-1.5">
              <h4 className="text-xs font-bold uppercase tracking-wide text-gray-800">
                {inn.battingTeam} — Innings {inn.innings}
              </h4>
              <span className="text-xs font-bold text-gray-900 tabular-nums">
                {inn.runs}/{inn.wickets} ({inn.overs} ov • Extras {inn.extras})
              </span>
            </div>

            {inn.batting.length === 0 ? (
              <p className="text-xs text-gray-500">No deliveries yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-gray-600">
                      <th className="py-1.5 px-2 font-semibold">Batter</th>
                      <th className="py-1.5 px-2 text-right font-semibold">R</th>
                      <th className="py-1.5 px-2 text-right font-semibold">B</th>
                      <th className="py-1.5 px-2 text-right font-semibold">4s</th>
                      <th className="py-1.5 px-2 text-right font-semibold">6s</th>
                      <th className="py-1.5 px-2 text-right font-semibold">SR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {inn.batting.map((b) => (
                      <tr key={b.name}>
                        <td className="py-1.5 px-2">
                          <span className="font-medium text-gray-900">
                            {b.name}
                          </span>
                          <span className="block text-[11px] text-gray-500">
                            {b.isOut ? b.dismissal : "not out"}
                          </span>
                        </td>
                        <td className="px-2 text-right font-bold text-gray-900">
                          {b.runs}
                        </td>
                        <td className="px-2 text-right text-gray-700">
                          {b.balls}
                        </td>
                        <td className="px-2 text-right text-gray-700">
                          {b.fours}
                        </td>
                        <td className="px-2 text-right text-gray-700">
                          {b.sixes}
                        </td>
                        <td className="px-2 text-right text-gray-700">
                          {b.strikeRate.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {inn.bowling.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs tabular-nums">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-gray-600">
                      <th className="py-1.5 px-2 font-semibold">Bowler</th>
                      <th className="py-1.5 px-2 text-right font-semibold">O</th>
                      <th className="py-1.5 px-2 text-right font-semibold">R</th>
                      <th className="py-1.5 px-2 text-right font-semibold">W</th>
                      <th className="py-1.5 px-2 text-right font-semibold">
                        Econ
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {inn.bowling.map((bw) => (
                      <tr key={bw.name}>
                        <td className="py-1.5 px-2 font-medium text-gray-900">
                          {bw.name}
                        </td>
                        <td className="px-2 text-right text-gray-700">
                          {bw.overs}
                        </td>
                        <td className="px-2 text-right text-gray-700">
                          {bw.runsConceded}
                        </td>
                        <td className="px-2 text-right font-bold text-gray-900">
                          {bw.wickets}
                        </td>
                        <td className="px-2 text-right text-gray-700">
                          {bw.economy.toFixed(2)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

export function InningsSummaryCard({
  summaries,
}: {
  summaries: InningsSummary[];
}) {
  return (
    <section
      aria-label="Innings highlights"
      className="rounded-md border border-gray-300 bg-white"
    >
      <div className="border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Innings Highlights
        </h3>
      </div>
      {summaries.length === 0 ? (
        <p className="p-4 text-xs text-gray-500">
          Key innings highlights will appear at the innings break.
        </p>
      ) : (
        <div className="divide-y divide-gray-200">
          {summaries.map((s) => (
            <div key={`${s.cycleId}-${s.innings}`} className="p-4">
              <p className="text-xs font-bold text-gray-900">
                Innings {s.innings} — {s.battingTeam} {s.scoreText}
              </p>
              <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-gray-700">
                {s.highlights.map((h, idx) => (
                  <li key={idx}>{h}</li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
