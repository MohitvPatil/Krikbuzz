"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bell, BellOff, LogOut, RefreshCw, WifiOff } from "lucide-react";
import { useMatchLive } from "@/hooks/useMatchSocket";
import type { AuthUser, MatchInfo } from "@/lib/cricket/types";
import { AskMatch } from "./AskMatch";
import { AuthModal } from "./AuthModal";
import { BallFeed } from "./BallFeed";
import { ChatPanel } from "./ChatPanel";
import { Leaderboard } from "./Leaderboard";
import { PredictionsPanel } from "./PredictionsPanel";
import { Scoreboard } from "./Scoreboard";

type MobileTab = "live" | "predict" | "chat" | "ask";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function MatchCentre({ matchId = "demo" }: { matchId?: string }) {
  const {
    match,
    scorecard,
    balls,
    chat,
    leaderboard,
    summaries,
    connectionState,
    isOfflineCache,
    error,
    refreshLeaderboard,
    retry,
  } = useMatchLive(matchId);

  const [tab, setTab] = useState<MobileTab>("live");
  const [showFullScorecard, setShowFullScorecard] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [allMatches, setAllMatches] = useState<MatchInfo[]>([]);
  const [simBusy, setSimBusy] = useState(false);

  useEffect(() => {
    fetch("/api/matches")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.matches) setAllMatches(data.matches);
      })
      .catch(() => {});

    const savedToken = localStorage.getItem("krikbuzz:token");
    const savedUser = localStorage.getItem("krikbuzz:user");
    if (savedToken && savedUser) {
      try {
        setToken(savedToken);
        setUser(JSON.parse(savedUser) as AuthUser);
      } catch {
        localStorage.removeItem("krikbuzz:token");
        localStorage.removeItem("krikbuzz:user");
      }
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(async (reg) => {
          const existing = await reg.pushManager.getSubscription();
          if (existing) setPushEnabled(true);
        })
        .catch(() => {});
    }
  }, []);

  function handleAuthenticated(nextToken: string, nextUser: AuthUser) {
    setToken(nextToken);
    setUser(nextUser);
    localStorage.setItem("krikbuzz:token", nextToken);
    localStorage.setItem("krikbuzz:user", JSON.stringify(nextUser));
  }

  function handleLogout() {
    setToken(null);
    setUser(null);
    localStorage.removeItem("krikbuzz:token");
    localStorage.removeItem("krikbuzz:user");
  }

  async function triggerAdminSimulate(payload: Record<string, unknown>) {
    if (!token || user?.role !== "admin") return;
    setSimBusy(true);
    try {
      await fetch(`/api/matches/${encodeURIComponent(matchId)}/simulate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
      });
    } finally {
      setSimBusy(false);
    }
  }

  async function toggleWicketPush() {
    setPushStatusMsg(null);
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) {
      setPushStatusMsg("Push notifications are not supported in this browser.");
      return;
    }

    try {
      const reg = await navigator.serviceWorker.ready;
      const existing = await reg.pushManager.getSubscription();

      if (existing) {
        await fetch("/api/push/subscribe", {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: existing.endpoint }),
        });
        await existing.unsubscribe();
        setPushEnabled(false);
        setPushStatusMsg("Wicket alerts turned off.");
        return;
      }

      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatusMsg("Notification permission denied.");
        return;
      }

      const keyRes = await fetch("/api/push/subscribe");
      const { publicKey } = await keyRes.json();
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey) as unknown as BufferSource,
      });

      const subJson = sub.toJSON();
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(subJson),
      });
      setPushEnabled(true);
      setPushStatusMsg("Wicket push alerts enabled.");
    } catch {
      setPushStatusMsg("Could not configure push notifications.");
    }
  }

  return (
    <div className="min-h-screen bg-[#f2f4f7] text-gray-900">
      {/* Simple Top Header */}
      <header className="sticky top-0 z-30 border-b border-[#00634c] bg-[#007a5e] text-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-2.5">
          <div className="flex items-center gap-2">
            <span className="rounded bg-white px-1.5 py-0.5 text-xs font-black tracking-tight text-[#007a5e]">
              KB
            </span>
            <h1 className="text-base font-bold tracking-tight text-white">
              Krikbuzz Live
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="rounded bg-[#00634c] px-2 py-0.5 text-[11px] font-semibold">
              {connectionState === "live" && "Live"}
              {connectionState === "reconnecting" && "Syncing..."}
              {connectionState === "offline" && "Offline"}
              {connectionState === "loading" && "Connecting..."}
              {connectionState === "error" && "Disconnected"}
            </span>

            <button
              type="button"
              onClick={() => void toggleWicketPush()}
              aria-label={
                pushEnabled ? "Disable wicket alerts" : "Enable wicket alerts"
              }
              title="Wicket push notifications"
              className={`rounded border p-1.5 ${
                pushEnabled
                  ? "border-white bg-white text-[#007a5e]"
                  : "border-white/30 text-white hover:bg-[#00634c]"
              }`}
            >
              {pushEnabled ? (
                <Bell className="h-4 w-4" />
              ) : (
                <BellOff className="h-4 w-4" />
              )}
            </button>

            {user ? (
              <div className="flex items-center gap-2 border-l border-[#00634c] pl-2.5 text-xs">
                <span className="max-w-[110px] truncate font-semibold">
                  {user.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  aria-label="Log out"
                  className="rounded border border-white/25 p-1 hover:bg-[#00634c]"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setAuthOpen(true)}
                className="rounded bg-white px-3 py-1 text-xs font-bold text-[#007a5e] hover:bg-gray-100"
              >
                Sign In
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-3 py-4 sm:px-4">
        {allMatches.length > 1 && (
          <div className="mb-3 flex items-center gap-2 overflow-x-auto rounded border border-gray-300 bg-white px-3 py-2 text-xs">
            <span className="shrink-0 font-bold uppercase text-gray-500">
              Matches:
            </span>
            <div className="flex items-center divide-x divide-gray-200">
              {allMatches.map((m) => (
                <Link
                  key={m.id}
                  href={m.id === "demo" ? "/" : `/matches/${m.id}`}
                  className={`shrink-0 px-3 py-0.5 font-semibold ${
                    m.id === matchId
                      ? "text-[#007a5e] underline underline-offset-4"
                      : "text-gray-700 hover:text-gray-900"
                  }`}
                >
                  {m.teamAShort} vs {m.teamBShort}
                </Link>
              ))}
            </div>
          </div>
        )}

        {user?.role === "admin" && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded border border-gray-300 bg-white px-3 py-2 text-xs">
            <span className="font-bold uppercase text-gray-600">
              Admin Simulate:
            </span>
            {(
              [
                ["Dot", { runsBat: 0, extrasType: "none", isWicket: false }],
                ["1 Run", { runsBat: 1, extrasType: "none", isWicket: false }],
                ["Four", { runsBat: 4, extrasType: "none", isWicket: false }],
                ["Six", { runsBat: 6, extrasType: "none", isWicket: false }],
                ["Wide", { runsBat: 0, extrasType: "wide", extrasRuns: 1, isWicket: false }],
                ["Wicket", { runsBat: 0, extrasType: "none", isWicket: true, wicketType: "bowled" }],
              ] as const
            ).map(([label, payload]) => (
              <button
                key={label}
                type="button"
                disabled={simBusy}
                onClick={() => void triggerAdminSimulate(payload)}
                className="rounded border border-gray-300 bg-gray-50 px-2.5 py-1 font-semibold text-gray-800 hover:border-[#007a5e] hover:bg-white disabled:opacity-50"
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {isOfflineCache && (
          <div
            role="status"
            className="mb-3 flex items-center justify-between rounded border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900"
          >
            <span className="inline-flex items-center gap-1.5">
              <WifiOff className="h-3.5 w-3.5" />
              Offline — showing last cached scorecard.
            </span>
            <button
              type="button"
              onClick={retry}
              className="inline-flex items-center gap-1 font-semibold underline"
            >
              <RefreshCw className="h-3 w-3" /> Retry
            </button>
          </div>
        )}

        {pushStatusMsg && (
          <div className="mb-3 rounded border border-gray-300 bg-white px-3 py-2 text-xs text-gray-800">
            {pushStatusMsg}
          </div>
        )}

        {connectionState === "loading" && !match && (
          <div className="space-y-3">
            <div className="h-36 rounded-md border border-gray-200 bg-white p-4 text-sm text-gray-500">
              Loading match centre...
            </div>
          </div>
        )}

        {error && !match && (
          <div
            role="alert"
            className="rounded-md border border-red-300 bg-white p-6 text-center"
          >
            <p className="text-sm font-medium text-red-700">{error}</p>
            <button
              type="button"
              onClick={retry}
              className="mt-3 rounded bg-[#007a5e] px-4 py-1.5 text-xs font-semibold text-white"
            >
              Retry
            </button>
          </div>
        )}

        {match && (
          <div className="space-y-4">
            <Scoreboard
              match={match}
              scorecard={scorecard}
              summaries={summaries}
              showFullScorecard={showFullScorecard}
              onToggleFullScorecard={() =>
                setShowFullScorecard((prev) => !prev)
              }
            />

            {/* Mobile Tab Navigation */}
            <nav
              aria-label="Match centre sections"
              className="grid grid-cols-4 divide-x divide-gray-200 overflow-hidden rounded-md border border-gray-300 bg-white lg:hidden"
            >
              {(
                [
                  ["live", "Live"],
                  ["predict", "Predict"],
                  ["chat", "Chat"],
                  ["ask", "Ask Match"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setTab(key)}
                  aria-current={tab === key ? "page" : undefined}
                  className={`py-2 text-xs font-semibold ${
                    tab === key
                      ? "bg-[#007a5e] text-white"
                      : "text-gray-700 hover:bg-gray-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </nav>

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
              <div
                className={`lg:col-span-7 ${
                  tab === "live" ? "block" : "hidden lg:block"
                }`}
              >
                <BallFeed balls={balls} />
              </div>

              <div className="space-y-4 lg:col-span-5">
                <div
                  className={
                    tab === "predict" ? "space-y-4" : "hidden space-y-4 lg:block"
                  }
                >
                  <PredictionsPanel
                    match={match}
                    scorecard={scorecard}
                    token={token}
                    user={user}
                    onRequireAuth={() => setAuthOpen(true)}
                    onPredictionSubmitted={() => void refreshLeaderboard()}
                  />
                  <Leaderboard
                    entries={leaderboard}
                    currentUserId={user?.id}
                  />
                </div>

                <div className={tab === "ask" ? "block" : "hidden lg:block"}>
                  <AskMatch matchId={match.id} />
                </div>

                <div className={tab === "chat" ? "block" : "hidden lg:block"}>
                  <ChatPanel
                    matchId={match.id}
                    messages={chat}
                    token={token}
                    user={user}
                    onRequireAuth={() => setAuthOpen(true)}
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </main>

      <AuthModal
        open={authOpen}
        onClose={() => setAuthOpen(false)}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
