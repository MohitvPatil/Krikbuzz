"use client";

import type { BallEvent } from "@/lib/cricket/types";

interface BallFeedProps {
  balls: BallEvent[];
}

function getBallBadge(ball: BallEvent): { label: string; classes: string } {
  if (ball.isWicket) {
    return {
      label: "W",
      classes: "bg-red-600 text-white border-red-600",
    };
  }
  if (ball.extrasType === "wide") {
    return {
      label: `${ball.totalRuns}wd`,
      classes: "bg-amber-100 text-amber-900 border-amber-300",
    };
  }
  if (ball.extrasType === "noball") {
    return {
      label: `${ball.totalRuns}nb`,
      classes: "bg-amber-100 text-amber-900 border-amber-300",
    };
  }
  if (ball.runsBat === 6) {
    return {
      label: "6",
      classes: "bg-blue-700 text-white border-blue-700",
    };
  }
  if (ball.runsBat === 4) {
    return {
      label: "4",
      classes: "bg-[#007a5e] text-white border-[#007a5e]",
    };
  }
  if (ball.totalRuns === 0) {
    return {
      label: "0",
      classes: "bg-gray-100 text-gray-700 border-gray-300",
    };
  }
  return {
    label: String(ball.totalRuns),
    classes: "bg-gray-200 text-gray-900 border-gray-300",
  };
}

export function BallFeed({ balls }: BallFeedProps) {
  const ordered = [...balls].sort((a, b) => b.seq - a.seq);

  return (
    <section
      aria-label="Ball-by-ball commentary"
      className="rounded-md border border-gray-300 bg-white"
    >
      <div className="border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Commentary
        </h3>
      </div>

      {ordered.length === 0 ? (
        <div className="p-6 text-center text-sm text-gray-500">
          Waiting for the first delivery...
        </div>
      ) : (
        <div className="divide-y divide-gray-200">
          {ordered.slice(0, 40).map((ball) => {
            const badge = getBallBadge(ball);
            const overLabel = `${ball.over - 1}.${ball.ballInOver}`;

            return (
              <article key={ball.seq} className="flex items-start gap-3 px-4 py-3">
                <div className="flex w-10 shrink-0 flex-col items-center gap-1 pt-0.5">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold tabular-nums ${badge.classes}`}
                  >
                    {badge.label}
                  </span>
                  <span className="text-[11px] font-semibold text-gray-500 tabular-nums">
                    {overLabel}
                  </span>
                </div>

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                    <span className="font-semibold text-gray-800">
                      {ball.bowler} to {ball.batsman}
                    </span>
                    <span className="tabular-nums">#{ball.seq}</span>
                  </div>
                  <p className="mt-1 text-sm leading-snug text-gray-800">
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
      )}
    </section>
  );
}
