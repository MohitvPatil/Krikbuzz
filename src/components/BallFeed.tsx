"use client";

import { memo, useMemo, useState } from "react";
import { getBallBadge } from "@/lib/cricket/ball-badge";
import type { BallEvent } from "@/lib/cricket/types";

interface BallFeedProps {
  balls: BallEvent[];
}

export const BallFeed = memo(function BallFeed({ balls }: BallFeedProps) {
  const [visibleOversCount, setVisibleOversCount] = useState(3);

  const { overKeys, ballsByOver } = useMemo(() => {
    let isAscending = true;
    for (let i = 1; i < balls.length; i++) {
      if (balls[i].seq < balls[i - 1].seq) {
        isAscending = false;
        break;
      }
    }
    const ordered = isAscending
      ? balls
      : [...balls].sort((a, b) => a.seq - b.seq);

    const keys: string[] = [];
    const grouped = new Map<string, BallEvent[]>();

    for (let i = ordered.length - 1; i >= 0; i--) {
      const ball = ordered[i];
      const key = `${ball.innings}-${ball.over}`;
      let list = grouped.get(key);
      if (!list) {
        keys.push(key);
        list = [];
        grouped.set(key, list);
      }
      list.push(ball);
    }

    return { overKeys: keys, ballsByOver: grouped };
  }, [balls]);

  const visibleKeys = overKeys.slice(0, visibleOversCount);
  const remainingOvers = Math.max(0, overKeys.length - visibleOversCount);

  return (
    <section
      aria-label="Ball-by-ball commentary"
      className="rounded-md border border-gray-300 bg-white"
      style={{ overflowAnchor: "none" }}
    >
      <div className="flex h-10 items-center justify-between border-b border-gray-200 bg-gray-50 px-4">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Commentary
        </h3>
        {overKeys.length > 0 && (
          <span className="shrink-0 text-[11px] text-gray-500 tabular-nums">
            Last {Math.min(visibleOversCount, overKeys.length)} of{" "}
            {overKeys.length} over{overKeys.length === 1 ? "" : "s"}
          </span>
        )}
      </div>

      {visibleKeys.length === 0 ? (
        <div className="p-6 text-center text-sm text-gray-500">
          Waiting for the first delivery...
        </div>
      ) : (
        <>
          <div className="divide-y divide-gray-200">
            {visibleKeys.map((key) => {
              const overBalls = ballsByOver.get(key) || [];
              const first = overBalls[0];
              const overRuns = overBalls.reduce((s, b) => s + b.totalRuns, 0);
              const overWickets = overBalls.filter((b) => b.isWicket).length;

              return (
                <div key={key}>
                  <div className="flex items-center justify-between bg-gray-50/90 px-4 py-1.5 text-[11px] font-semibold text-gray-600 tabular-nums">
                    <span>
                      Inn {first.innings} • Over {first.over} (
                      {first.battingTeam})
                    </span>
                    <span>
                      {overRuns} run{overRuns === 1 ? "" : "s"}
                      {overWickets > 0
                        ? ` • ${overWickets} wkt${overWickets === 1 ? "" : "s"}`
                        : ""}
                    </span>
                  </div>

                  <div className="divide-y divide-gray-100">
                    {overBalls.map((ball) => {
                      const badge = getBallBadge(ball);
                      const overLabel = `${ball.over - 1}.${ball.ballInOver}`;
                      const rowHighlight = ball.isWicket
                        ? "border-l-2 border-l-red-600 bg-red-50/35"
                        : ball.runsBat >= 4
                          ? "border-l-2 border-l-[#007a5e] bg-emerald-50/25"
                          : "";

                      return (
                        <article
                          key={ball.seq}
                          className={`flex items-start gap-3 px-4 py-3 ${rowHighlight}`}
                        >
                          <div className="flex w-10 shrink-0 flex-col items-center gap-1 pt-0.5">
                            <span
                              className={`flex h-7 min-w-7 items-center justify-center rounded-full border px-1 text-[11px] font-bold tabular-nums ${badge.classes}`}
                            >
                              {badge.label}
                            </span>
                            <span className="text-[11px] font-semibold text-gray-500 tabular-nums">
                              {overLabel}
                            </span>
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="truncate text-xs font-semibold text-gray-800">
                              {ball.bowler} to {ball.batsman}
                            </div>
                            <p className="mt-1 min-h-[40px] text-sm leading-snug text-gray-800">
                              {ball.commentary ||
                                (ball.isWicket
                                  ? `WICKET! ${ball.dismissedPlayer || ball.batsman} is ${ball.wicketType || "out"}.`
                                  : `${ball.totalRuns} run${ball.totalRuns === 1 ? "" : "s"}.`)}
                            </p>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>

          {(remainingOvers > 0 || visibleOversCount > 3) && (
            <div className="flex items-center justify-center gap-3 border-t border-gray-200 bg-gray-50 px-4 py-2.5">
              {remainingOvers > 0 && (
                <button
                  type="button"
                  onClick={() => setVisibleOversCount((c) => c + 3)}
                  className="rounded border border-gray-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-[#007a5e] hover:border-[#007a5e] hover:bg-gray-50"
                >
                  See More ({remainingOvers} older over
                  {remainingOvers === 1 ? "" : "s"})
                </button>
              )}
              {visibleOversCount > 3 && (
                <button
                  type="button"
                  onClick={() => setVisibleOversCount(3)}
                  className="text-xs font-semibold text-gray-600 hover:text-gray-900"
                >
                  Show Last 3 Overs
                </button>
              )}
            </div>
          )}
        </>
      )}
    </section>
  );
});
