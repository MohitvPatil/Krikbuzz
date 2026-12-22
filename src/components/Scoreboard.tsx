"use client";

import type {
  InningsSummary,
  MatchInfo,
  MatchScorecard,
} from "@/lib/cricket/types";

interface ScoreboardProps {
  match: MatchInfo;
  scorecard: MatchScorecard | null;
  summaries: InningsSummary[];
  showFullScorecard: boolean;
  onToggleFullScorecard: () => void;
}

export function Scoreboard({
  match,
  scorecard,
  summaries,
  showFullScorecard,
  onToggleFullScorecard,
}: ScoreboardProps) {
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
            {match.venue || "Live T20"} • {match.oversLimit} Overs • Cycle #
            {match.currentCycle}
          </p>
        </div>
        <span className="rounded border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-red-700">
          Live
        </span>
      </div>

      {/* Main score display */}
      <div className="px-4 py-3.5">
        <div className="flex flex-wrap items-baseline justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              {activeInn?.battingTeam || match.teamA} • Innings{" "}
              {activeInn?.innings || 1}
            </p>
            <div className="mt-1 flex items-baseline gap-2 tabular-nums">
              <span className="text-3xl font-bold text-gray-900">
                {activeInn ? `${activeInn.runs}/${activeInn.wickets}` : "0/0"}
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
            {scorecard?.target !== null && scorecard?.target !== undefined && (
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
              <p className="mb-1 text-[11px] font-semibold uppercase text-gray-500">
                Batters
              </p>
              {strikerStats && (
                <div className="flex justify-between font-semibold text-gray-900 tabular-nums">
                  <span>{strikerStats.name}*</span>
                  <span>
                    {strikerStats.runs} ({strikerStats.balls})
                  </span>
                </div>
              )}
              {nonStrikerStats && (
                <div className="mt-1 flex justify-between text-gray-700 tabular-nums">
                  <span>{nonStrikerStats.name}</span>
                  <span>
                    {nonStrikerStats.runs} ({nonStrikerStats.balls})
                  </span>
                </div>
              )}
            </div>

            {bowlerStats && (
              <div className="p-2.5">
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
                <p className="mt-1 text-gray-500 tabular-nums">
                  Econ {bowlerStats.economy.toFixed(2)}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Innings Summaries */}
        {summaries.length > 0 && (
          <div className="mt-3 space-y-2">
            {summaries.map((s) => (
              <div
                key={`${s.cycleId}-${s.innings}`}
                className="rounded border border-gray-200 bg-gray-50 p-3"
              >
                <p className="text-xs font-bold text-gray-900">
                  Innings {s.innings} Summary — {s.battingTeam} {s.scoreText}
                </p>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-gray-700">
                  {s.highlights.map((h, idx) => (
                    <li key={idx}>{h}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="border-t border-gray-200 bg-gray-50 px-4 py-2">
        <button
          type="button"
          onClick={onToggleFullScorecard}
          aria-expanded={showFullScorecard}
          className="text-xs font-semibold text-[#007a5e] hover:underline"
        >
          {showFullScorecard ? "Hide Full Scorecard" : "View Full Scorecard"}
        </button>
      </div>

      {showFullScorecard && scorecard && (
        <div className="space-y-5 border-t border-gray-200 px-4 py-4">
          {scorecard.innings.map((inn) => (
            <div key={inn.innings} className="space-y-2.5">
              <div className="flex items-center justify-between border-b border-gray-200 pb-1.5">
                <h3 className="text-xs font-bold uppercase tracking-wide text-gray-800">
                  {inn.battingTeam} Innings
                </h3>
                <span className="text-xs font-bold text-gray-900 tabular-nums">
                  {inn.runs}/{inn.wickets} ({inn.overs} ov)
                </span>
              </div>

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
                        <td className="px-2 text-right text-gray-700">{b.balls}</td>
                        <td className="px-2 text-right text-gray-700">{b.fours}</td>
                        <td className="px-2 text-right text-gray-700">{b.sixes}</td>
                        <td className="px-2 text-right text-gray-700">
                          {b.strikeRate.toFixed(1)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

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
      )}
    </section>
  );
}
