"use client";

import { useState } from "react";
import { getBallBadge } from "@/lib/cricket/ball-badge";
import { formatOvers } from "@/lib/cricket/engine";
import { getTeamLineup } from "@/lib/cricket/teams";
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

  const creaseBatters = activeInn
    ? activeInn.batting
        .filter(
          (b) =>
            b.name === scorecard?.currentStriker ||
            b.name === scorecard?.currentNonStriker
        )
        .slice(0, 2)
    : [];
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
        <div className="min-w-0">
          <h2 className="truncate text-sm font-bold text-gray-900 sm:text-base">
            {match.title}
          </h2>
          <p className="truncate text-xs text-gray-500">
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
          className={`w-20 shrink-0 rounded border py-0.5 text-center text-[11px] font-bold uppercase tracking-wide ${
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
              <div className="min-w-[180px]">
                <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
                  {activeInn?.battingTeam || match.teamA} • Innings{" "}
                  {activeInn?.innings || 1}
                </p>
                <div className="mt-1 flex items-baseline gap-2 tabular-nums">
                  <span className="inline-block min-w-[76px] text-3xl font-bold text-gray-900">
                    {activeInn
                      ? `${activeInn.runs}/${activeInn.wickets}`
                      : "0/0"}
                  </span>
                  <span className="inline-block min-w-[72px] text-base font-medium text-gray-600">
                    ({activeInn?.overs || "0.0"} ov)
                  </span>
                </div>
              </div>

              <div className="flex gap-5 text-right tabular-nums">
                <div className="min-w-[52px]">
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
                      <div className="min-w-[52px]">
                        <p className="text-[11px] font-medium uppercase text-gray-500">
                          Target
                        </p>
                        <p className="text-sm font-bold text-gray-900">
                          {scorecard.target}
                        </p>
                      </div>
                      {scorecard.requiredRunRate !== null && (
                        <div className="min-w-[52px]">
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
              <p className="mt-2.5 min-h-[18px] text-xs font-semibold text-[#007a5e] tabular-nums">
                {scorecard.resultText
                  ? scorecard.resultText
                  : `${activeInn?.battingTeam} need ${scorecard.requiredRuns} runs in ${scorecard.ballsRemaining} balls`}
              </p>
            )}

            {/* Current crease & bowler compact panel with pixel-locked columns so live updates never shift */}
            {(creaseBatters.length > 0 || bowlerStats) && (
              <div className="mt-3 grid grid-cols-1 divide-y divide-gray-200 rounded border border-gray-200 bg-gray-50 text-xs sm:grid-cols-2 sm:divide-x sm:divide-y-0">
                <div className="min-h-[96px] p-2.5">
                  <div className="grid grid-cols-[minmax(0,1fr)_40px_40px_52px] items-center pb-1 text-[11px] font-semibold uppercase text-gray-500">
                    <span>Batters</span>
                    <span className="text-right">R</span>
                    <span className="text-right">B</span>
                    <span className="text-right">SR</span>
                  </div>
                  <div className="divide-y divide-gray-200/70">
                    {creaseBatters.map((batter) => {
                      const isStriker =
                        batter.name === scorecard?.currentStriker;
                      return (
                        <div
                          key={batter.name}
                          className="grid h-7 grid-cols-[minmax(0,1fr)_40px_40px_52px] items-center tabular-nums"
                        >
                          <div
                            className={`flex min-w-0 items-center pr-2 ${
                              isStriker
                                ? "font-semibold text-gray-900"
                                : "font-normal text-gray-700"
                            }`}
                          >
                            <span className="truncate">{batter.name}</span>
                            <span className="inline-block w-2.5 shrink-0 text-right">
                              {isStriker ? "*" : ""}
                            </span>
                          </div>
                          <span className="text-right font-medium text-gray-900">
                            {batter.runs}
                          </span>
                          <span className="text-right font-medium text-gray-700">
                            {batter.balls}
                          </span>
                          <span className="text-right font-medium text-gray-700">
                            {batter.strikeRate.toFixed(1)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {bowlerStats && (
                  <div className="flex min-h-[96px] flex-col justify-between p-2.5">
                    <div>
                      <p className="mb-1 text-[11px] font-semibold uppercase text-gray-500">
                        Bowler
                      </p>
                      <div className="flex items-center justify-between gap-2 font-semibold text-gray-900 tabular-nums">
                        <span className="truncate">{bowlerStats.name}</span>
                        <span className="shrink-0">
                          {bowlerStats.wickets}-{bowlerStats.runsConceded} (
                          {bowlerStats.overs})
                        </span>
                      </div>
                    </div>

                    {/* Economy on left, current over delivery circles on right directly under bowler score */}
                    <div className="mt-2 flex min-h-[26px] items-center justify-between gap-2">
                      <span className="w-20 shrink-0 text-gray-600 tabular-nums">
                        Econ {bowlerStats.economy.toFixed(2)}
                      </span>
                      <div
                        className="ml-auto flex min-h-[24px] flex-nowrap items-center justify-end gap-1 overflow-x-auto"
                        aria-label="Current over deliveries"
                      >
                        {currentOverBalls.map((ball) => {
                          const badge = getBallBadge(ball);
                          return (
                            <span
                              key={ball.seq}
                              className={`flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full border px-1 text-[10px] font-bold tabular-nums ${badge.classes}`}
                            >
                              {badge.label}
                            </span>
                          );
                        })}
                      </div>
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
  match,
  scorecard,
  balls = [],
}: {
  match?: MatchInfo;
  scorecard: MatchScorecard | null;
  balls?: BallEvent[];
}) {
  const [selectedInnings, setSelectedInnings] = useState<number | "all">("all");

  if (!scorecard || scorecard.innings.length === 0) {
    return (
      <section
        aria-label="Full Scorecard"
        className="rounded-md border border-gray-300 bg-white p-8 text-center text-sm text-gray-500"
      >
        Scorecard will appear once the first ball is bowled.
      </section>
    );
  }

  const inningsToShow =
    selectedInnings === "all"
      ? scorecard.innings
      : scorecard.innings.filter((i) => i.innings === selectedInnings);

  const visibleInnings =
    inningsToShow.length > 0 ? inningsToShow : scorecard.innings;

  return (
    <section
      aria-label="Full Scorecard"
      className="rounded-md border border-gray-300 bg-white"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-200 bg-gray-50 px-4 py-3">
        <div>
          <h3 className="text-xs font-bold uppercase tracking-wide text-gray-800">
            Full Scorecard
          </h3>
          {scorecard.resultText && (
            <p className="mt-0.5 text-xs font-semibold text-[#007a5e]">
              {scorecard.resultText}
            </p>
          )}
        </div>

        {scorecard.innings.length > 1 && (
          <div
            role="group"
            aria-label="Filter innings"
            className="flex flex-wrap items-center gap-1"
          >
            <button
              type="button"
              onClick={() => setSelectedInnings("all")}
              className={`rounded border px-2.5 py-1 text-[11px] font-semibold transition ${
                selectedInnings === "all"
                  ? "border-[#007a5e] bg-[#007a5e] text-white"
                  : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
              }`}
            >
              All Innings
            </button>
            {scorecard.innings.map((inn) => (
              <button
                key={inn.innings}
                type="button"
                onClick={() => setSelectedInnings(inn.innings)}
                className={`rounded border px-2.5 py-1 text-[11px] font-semibold transition tabular-nums ${
                  selectedInnings === inn.innings
                    ? "border-[#007a5e] bg-[#007a5e] text-white"
                    : "border-gray-300 bg-white text-gray-700 hover:bg-gray-100"
                }`}
              >
                Inn {inn.innings}: {inn.battingTeam} {inn.runs}/{inn.wickets}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="divide-y divide-gray-200">
        {visibleInnings.map((inn) => {
          const innBalls = balls
            .filter((b) => b.innings === inn.innings)
            .sort((a, b) => a.seq - b.seq);

          const wides = innBalls
            .filter((b) => b.extrasType === "wide")
            .reduce((s, b) => s + b.extrasRuns, 0);
          const noballs = innBalls
            .filter((b) => b.extrasType === "noball")
            .reduce((s, b) => s + b.extrasRuns, 0);
          const byes = innBalls
            .filter((b) => b.extrasType === "bye")
            .reduce((s, b) => s + b.extrasRuns, 0);
          const legbyes = innBalls
            .filter((b) => b.extrasType === "legbye")
            .reduce((s, b) => s + b.extrasRuns, 0);

          const fallOfWickets: string[] = [];
          let runningScore = 0;
          let runningWickets = 0;
          let runningLegal = 0;
          for (const b of innBalls) {
            runningScore += b.totalRuns;
            if (b.isLegal) runningLegal += 1;
            if (b.isWicket) {
              runningWickets += 1;
              fallOfWickets.push(
                `${runningWickets}-${runningScore} (${
                  b.dismissedPlayer || b.batsman
                }, ${formatOvers(runningLegal)} ov)`
              );
            }
          }

          const battedSet = new Set(inn.batting.map((b) => b.name));
          const lineup = match
            ? getTeamLineup(inn.battingTeam, match.format || "T20").batters
            : [];
          const didNotBat = lineup.filter((name) => !battedSet.has(name));

          const isActiveInnings = inn.innings === scorecard.currentInnings;

          return (
            <div key={inn.innings} className="p-4 sm:p-5">
              {/* Innings Banner */}
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded border border-gray-200 bg-gray-50 px-3.5 py-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-gray-900">
                    {inn.battingTeam}
                  </span>
                  <span className="rounded border border-gray-300 bg-white px-2 py-0.5 text-[10px] font-bold uppercase text-gray-600">
                    Innings {inn.innings}
                  </span>
                </div>
                <div className="flex items-baseline gap-2.5 tabular-nums">
                  <span className="text-base font-bold text-gray-900">
                    {inn.runs}/{inn.wickets}
                  </span>
                  <span className="text-xs font-medium text-gray-600">
                    ({inn.overs} ov • RR {inn.runRate.toFixed(2)})
                  </span>
                </div>
              </div>

              {/* Batting Table */}
              {inn.batting.length === 0 ? (
                <p className="py-2 text-xs text-gray-500">No deliveries yet.</p>
              ) : (
                <div className="overflow-x-auto rounded border border-gray-200">
                  <table className="w-full min-w-[460px] table-fixed text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-gray-200 bg-gray-50 text-[11px] uppercase text-gray-600">
                        <th className="py-2 pl-3 pr-2 font-semibold">Batter</th>
                        <th className="w-12 py-2 px-1.5 text-right font-semibold">
                          R
                        </th>
                        <th className="w-12 py-2 px-1.5 text-right font-semibold">
                          B
                        </th>
                        <th className="w-10 py-2 px-1.5 text-right font-semibold">
                          4s
                        </th>
                        <th className="w-10 py-2 px-1.5 text-right font-semibold">
                          6s
                        </th>
                        <th className="w-16 py-2 pl-1.5 pr-3 text-right font-semibold">
                          SR
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {inn.batting.map((b) => {
                        const onStrike =
                          isActiveInnings && b.name === scorecard.currentStriker;
                        const atCrease =
                          isActiveInnings &&
                          (b.name === scorecard.currentStriker ||
                            b.name === scorecard.currentNonStriker);
                        return (
                          <tr
                            key={b.name}
                            className={atCrease ? "bg-emerald-50/40" : ""}
                          >
                            <td className="py-2 pl-3 pr-2">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`truncate ${
                                    atCrease
                                      ? "font-bold text-gray-900"
                                      : "font-medium text-gray-900"
                                  }`}
                                >
                                  {b.name}
                                  {onStrike ? "*" : ""}
                                </span>
                              </div>
                              <span
                                className={`block truncate text-[11px] ${
                                  b.isOut
                                    ? "text-gray-500"
                                    : "font-medium text-[#007a5e]"
                                }`}
                              >
                                {b.isOut ? b.dismissal : "not out"}
                              </span>
                            </td>
                            <td className="px-1.5 text-right font-bold text-gray-900">
                              {b.runs}
                            </td>
                            <td className="px-1.5 text-right text-gray-700">
                              {b.balls}
                            </td>
                            <td className="px-1.5 text-right text-gray-700">
                              {b.fours}
                            </td>
                            <td className="px-1.5 text-right text-gray-700">
                              {b.sixes}
                            </td>
                            <td className="pl-1.5 pr-3 text-right text-gray-700">
                              {b.strikeRate.toFixed(1)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                    <tfoot>
                      <tr className="border-t border-gray-200 bg-gray-50/70 text-gray-700">
                        <td className="py-2 pl-3 pr-2 font-semibold">Extras</td>
                        <td
                          colSpan={5}
                          className="py-2 pl-2 pr-3 text-right text-xs"
                        >
                          <strong className="text-gray-900">{inn.extras}</strong>
                          {innBalls.length > 0 && (
                            <span className="ml-1.5 text-gray-500">
                              (wd {wides}, nb {noballs}, b {byes}, lb {legbyes})
                            </span>
                          )}
                        </td>
                      </tr>
                      <tr className="border-t border-gray-200 bg-gray-100/80 text-gray-900">
                        <td className="py-2 pl-3 pr-2 font-bold">Total</td>
                        <td
                          colSpan={5}
                          className="py-2 pl-2 pr-3 text-right font-bold"
                        >
                          {inn.runs}/{inn.wickets}{" "}
                          <span className="font-normal text-gray-600">
                            ({inn.overs} ov, RR {inn.runRate.toFixed(2)})
                          </span>
                        </td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}

              {/* Did not bat & Fall of wickets */}
              {(didNotBat.length > 0 || fallOfWickets.length > 0) && (
                <div className="mt-3 space-y-2 rounded border border-gray-200 bg-gray-50/60 px-3.5 py-2.5 text-xs">
                  {didNotBat.length > 0 && (
                    <p className="leading-relaxed text-gray-600">
                      <span className="font-semibold text-gray-800">
                        {inn.completed ? "Did not bat: " : "Yet to bat: "}
                      </span>
                      {didNotBat.join(", ")}
                    </p>
                  )}
                  {fallOfWickets.length > 0 && (
                    <p className="leading-relaxed text-gray-600 tabular-nums">
                      <span className="font-semibold text-gray-800">
                        Fall of wickets:{" "}
                      </span>
                      {fallOfWickets.join(" • ")}
                    </p>
                  )}
                </div>
              )}

              {/* Bowling Table */}
              {inn.bowling.length > 0 && (
                <div className="mt-4 overflow-x-auto rounded border border-gray-200">
                  <table className="w-full min-w-[420px] table-fixed text-left text-xs tabular-nums">
                    <thead>
                      <tr className="border-b border-gray-200 bg-gray-50 text-[11px] uppercase text-gray-600">
                        <th className="py-2 pl-3 pr-2 font-semibold">Bowler</th>
                        <th className="w-14 py-2 px-1.5 text-right font-semibold">
                          O
                        </th>
                        <th className="w-12 py-2 px-1.5 text-right font-semibold">
                          R
                        </th>
                        <th className="w-12 py-2 px-1.5 text-right font-semibold">
                          W
                        </th>
                        <th className="w-16 py-2 pl-1.5 pr-3 text-right font-semibold">
                          Econ
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {inn.bowling.map((bw) => {
                        const isBowlingNow =
                          isActiveInnings && bw.name === scorecard.currentBowler;
                        return (
                          <tr
                            key={bw.name}
                            className={isBowlingNow ? "bg-emerald-50/40" : ""}
                          >
                            <td className="truncate py-2 pl-3 pr-2 font-medium text-gray-900">
                              {bw.name}
                              {isBowlingNow ? "*" : ""}
                            </td>
                            <td className="px-1.5 text-right text-gray-700">
                              {bw.overs}
                            </td>
                            <td className="px-1.5 text-right text-gray-700">
                              {bw.runsConceded}
                            </td>
                            <td className="px-1.5 text-right font-bold text-gray-900">
                              {bw.wickets}
                            </td>
                            <td className="pl-1.5 pr-3 text-right text-gray-700">
                              {bw.economy.toFixed(2)}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function MatchSnapshotCard({
  scorecard,
  balls,
}: {
  scorecard: MatchScorecard | null;
  balls: BallEvent[];
}) {
  const activeInn =
    scorecard?.innings.find((i) => i.innings === scorecard.currentInnings) ||
    scorecard?.innings[scorecard.innings.length - 1];

  const innBalls = activeInn
    ? balls.filter((b) => b.innings === activeInn.innings)
    : [];
  const fours = innBalls.filter((b) => b.runsBat === 4).length;
  const sixes = innBalls.filter((b) => b.runsBat === 6).length;

  const topBatters = activeInn
    ? [...activeInn.batting]
        .sort((a, b) => b.runs - a.runs || a.balls - b.balls)
        .slice(0, 3)
    : [];
  const topBowlers = activeInn
    ? [...activeInn.bowling]
        .sort((a, b) => b.wickets - a.wickets || a.runsConceded - b.runsConceded)
        .slice(0, 3)
    : [];

  return (
    <section
      aria-label="Match key stats"
      className="rounded-md border border-gray-300 bg-white"
    >
      <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Innings Snapshot
        </h3>
        {activeInn && (
          <span className="text-[11px] font-medium text-gray-600 tabular-nums">
            {fours} fours • {sixes} sixes • Extras {activeInn.extras}
          </span>
        )}
      </div>

      {!activeInn || innBalls.length === 0 ? (
        <p className="p-4 text-xs text-gray-500">
          Key batting and bowling performers will appear once play begins.
        </p>
      ) : (
        <div className="grid grid-cols-1 divide-y divide-gray-200 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="p-3.5">
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-gray-500">
              Top Batters ({activeInn.battingTeam})
            </h4>
            <ul className="space-y-1.5 text-xs tabular-nums">
              {topBatters.map((b) => (
                <li
                  key={b.name}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="truncate font-medium text-gray-900">
                    {b.name}
                    {!b.isOut ? "*" : ""}
                  </span>
                  <span className="shrink-0 text-gray-700">
                    <strong className="text-gray-900">{b.runs}</strong> ({b.balls})
                    <span className="ml-1.5 text-[11px] text-gray-500">
                      SR {b.strikeRate.toFixed(1)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>

          <div className="p-3.5">
            <h4 className="mb-2 text-[11px] font-bold uppercase tracking-wide text-gray-500">
              Top Bowlers ({activeInn.bowlingTeam})
            </h4>
            <ul className="space-y-1.5 text-xs tabular-nums">
              {topBowlers.map((bw) => (
                <li
                  key={bw.name}
                  className="flex items-center justify-between gap-2"
                >
                  <span className="truncate font-medium text-gray-900">
                    {bw.name}
                  </span>
                  <span className="shrink-0 text-gray-700">
                    <strong className="text-gray-900">
                      {bw.wickets}/{bw.runsConceded}
                    </strong>{" "}
                    ({bw.overs})
                    <span className="ml-1.5 text-[11px] text-gray-500">
                      Econ {bw.economy.toFixed(2)}
                    </span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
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
