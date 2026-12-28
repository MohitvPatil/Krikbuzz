"use client";

import { memo, useCallback, useEffect, useState } from "react";
import type {
  AuthUser,
  MatchInfo,
  MatchScorecard,
  PredictionBucket,
  PredictionRecord,
} from "@/lib/cricket/types";
import { safeJson } from "@/lib/safe-json";

interface PredictionsPanelProps {
  match: MatchInfo;
  scorecard: MatchScorecard | null;
  token: string | null;
  user: AuthUser | null;
  onRequireAuth: () => void;
  onPredictionSubmitted: () => void;
}

const BUCKETS: PredictionBucket[] = ["0-5", "6-10", "11+"];

export const PredictionsPanel = memo(function PredictionsPanel({
  match,
  scorecard,
  token,
  user,
  onRequireAuth,
  onPredictionSubmitted,
}: PredictionsPanelProps) {
  const [predictions, setPredictions] = useState<PredictionRecord[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const loadMine = useCallback(async () => {
    if (!token) {
      setPredictions([]);
      return;
    }
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(match.id)}/predictions`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      if (res.ok) {
        const data = await safeJson<{ predictions?: PredictionRecord[] }>(res);
        if (data) setPredictions(data.predictions ?? []);
      }
    } catch {
      // ignore offline
    }
  }, [match.id, token]);

  useEffect(() => {
    void loadMine();
  }, [loadMine, scorecard?.lastBallSeq]);

  const currentInnings = scorecard?.currentInnings || 1;
  const currentOver = scorecard?.currentOver || 1;
  const activeStarted = scorecard?.activeOverStarted ?? false;

  const inningsLimit = match.inningsLimit ?? (match.format === "TEST" ? 4 : 2);
  let targetInnings = currentInnings;
  let targetOver = activeStarted ? currentOver + 1 : currentOver;
  let isOpen = true;

  if (scorecard?.resultText) {
    isOpen = false;
  } else if (targetOver > match.oversLimit) {
    if (currentInnings < inningsLimit) {
      targetInnings = currentInnings + 1;
      targetOver = 1;
    } else {
      isOpen = false;
    }
  }

  const existingForTarget = predictions.find(
    (p) => p.innings === targetInnings && p.over === targetOver
  );

  async function submitBucket(bucket: PredictionBucket) {
    if (!user || !token) {
      onRequireAuth();
      return;
    }
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(match.id)}/predictions`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            innings: targetInnings,
            over: targetOver,
            bucket,
          }),
        }
      );
      const data = await safeJson<{ error?: string }>(res);
      if (!res.ok) {
        setError(data?.error || "Could not submit prediction");
        return;
      }
      setSuccess(
        `Saved "${bucket}" for Innings ${targetInnings}, Over ${targetOver}.`
      );
      await loadMine();
      onPredictionSubmitted();
    } catch {
      setError("Network error submitting prediction");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section
      aria-label="Over predictions"
      className="rounded-md border border-gray-300 bg-white"
    >
      <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50 px-4 py-2.5">
        <h3 className="text-xs font-bold uppercase tracking-wide text-gray-700">
          Over Prediction
        </h3>
        <span className="text-[11px] text-gray-500">
          10 pts exact • 3 pts adjacent
        </span>
      </div>

      <div className="p-4">
        {!isOpen ? (
          <p className="rounded border border-gray-200 bg-gray-50 p-3 text-xs text-gray-600">
            Predictions are closed for this match.
          </p>
        ) : (
          <>
            <p className="text-xs text-gray-700">
              Runs in{" "}
              <span className="font-bold text-gray-900">
                Innings {targetInnings}, Over {targetOver}
              </span>
              :
            </p>

            {existingForTarget ? (
              <div className="mt-2.5 rounded border border-gray-300 bg-gray-50 px-3 py-2 text-xs text-gray-800">
                Locked prediction:{" "}
                <strong className="text-[#007a5e]">
                  {existingForTarget.bucket} runs
                </strong>
              </div>
            ) : (
              <div className="mt-2.5 grid grid-cols-3 gap-2">
                {BUCKETS.map((bucket) => (
                  <button
                    key={bucket}
                    type="button"
                    disabled={submitting}
                    onClick={() => void submitBucket(bucket)}
                    className="rounded border border-gray-300 bg-white py-2 text-sm font-bold text-gray-900 hover:border-[#007a5e] hover:bg-gray-50 focus:outline-2 focus:outline-[#007a5e] disabled:opacity-50"
                  >
                    {bucket}
                  </button>
                ))}
              </div>
            )}
          </>
        )}

        {error && (
          <div
            role="alert"
            className="mt-3 rounded border border-red-300 bg-red-50 px-3 py-2 text-xs text-red-700"
          >
            {error}
          </div>
        )}
        {success && (
          <div className="mt-3 rounded border border-green-300 bg-green-50 px-3 py-2 text-xs text-green-800">
            {success}
          </div>
        )}

        {predictions.length > 0 && (
          <div className="mt-4 border-t border-gray-200 pt-3">
            <h4 className="text-[11px] font-bold uppercase text-gray-500">
              Your Picks
            </h4>
            <ul className="mt-2 divide-y divide-gray-100 text-xs">
              {predictions.map((p) => (
                <li
                  key={p.id}
                  className="flex items-center justify-between py-1.5 tabular-nums"
                >
                  <span className="text-gray-700">
                    Inn {p.innings} Ov {p.over}:{" "}
                    <strong className="text-gray-900">{p.bucket}</strong>
                  </span>
                  {p.status === "scored" ? (
                    <span className="font-bold text-[#007a5e]">
                      +{p.pointsAwarded} pts ({p.actualRuns}r)
                    </span>
                  ) : (
                    <span className="text-gray-500">Pending</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
});
