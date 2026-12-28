"use client";

import { memo } from "react";
import type { LeaderboardEntry } from "@/lib/cricket/types";

interface LeaderboardProps {
  entries: LeaderboardEntry[];
  currentUserId?: string;
}

export const Leaderboard = memo(function Leaderboard({
  entries,
  currentUserId,
}: LeaderboardProps) {
  return (
    <section
      aria-label="Prediction leaderboard"
      className="rounded-md border border-gray-300 bg-white"
    >
      <div className="border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Leaderboard
        </h3>
      </div>

      {entries.length === 0 ? (
        <p className="p-4 text-xs text-gray-500">
          No scored predictions yet.
        </p>
      ) : (
        <table className="w-full table-fixed text-left text-xs tabular-nums">
          <thead>
            <tr className="border-b border-gray-200 text-gray-500">
              <th className="w-10 py-2 pl-4 pr-2 font-semibold">#</th>
              <th className="py-2 px-2 font-semibold">Fan</th>
              <th className="w-14 py-2 px-2 text-right font-semibold">Exact</th>
              <th className="w-14 py-2 pl-2 pr-4 text-right font-semibold">
                Pts
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {entries.slice(0, 15).map((entry) => {
              const isMe = currentUserId && entry.userId === currentUserId;
              return (
                <tr
                  key={entry.userId}
                  className={isMe ? "bg-green-50/70 font-semibold" : ""}
                >
                  <td className="py-2 pl-4 pr-2 font-bold text-gray-700">
                    {entry.rank}
                  </td>
                  <td className="truncate py-2 px-2 text-gray-900">
                    {entry.name} {isMe ? "(You)" : ""}
                  </td>
                  <td className="py-2 px-2 text-right text-gray-600">
                    {entry.exactHits}
                  </td>
                  <td className="py-2 pl-2 pr-4 text-right font-bold text-[#007a5e]">
                    {entry.points}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
});
