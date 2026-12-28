"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Bell, BellOff, LogOut, RefreshCw, WifiOff } from "lucide-react";
import { useMatchLive } from "@/hooks/useMatchSocket";
import type {
  AuthUser,
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchFormat,
  MatchInfo,
} from "@/lib/cricket/types";
import { safeJson } from "@/lib/safe-json";
import { AskMatch } from "./AskMatch";
import { AuthModal } from "./AuthModal";
import { BallFeed } from "./BallFeed";
import { ChatPanel } from "./ChatPanel";
import { Leaderboard } from "./Leaderboard";
import { PredictionsPanel } from "./PredictionsPanel";
import {
  FullScorecard,
  InningsSummaryCard,
  MatchSnapshotCard,
  Scoreboard,
} from "./Scoreboard";

type MatchSection = "summary" | "scorecard" | "commentary";

const FORMAT_SECTIONS: Array<{ key: MatchFormat; label: string }> = [
  { key: "T20", label: "T20" },
  { key: "ODI", label: "ODI" },
  { key: "TEST", label: "Test" },
];

const MATCH_SECTIONS: Array<{ key: MatchSection; label: string }> = [
  { key: "summary", label: "Summary" },
  { key: "scorecard", label: "Scorecard" },
  { key: "commentary", label: "Commentary" },
];

const SCORER_ACTIONS: ReadonlyArray<
  readonly [string, Record<string, unknown>]
> = [
  ["Dot", { runsBat: 0, extrasType: "none", isWicket: false }],
  ["1 Run", { runsBat: 1, extrasType: "none", isWicket: false }],
  ["Four", { runsBat: 4, extrasType: "none", isWicket: false }],
  ["Six", { runsBat: 6, extrasType: "none", isWicket: false }],
  ["Wide", { runsBat: 0, extrasType: "wide", extrasRuns: 1, isWicket: false }],
  [
    "Wicket",
    { runsBat: 0, extrasType: "none", isWicket: true, wicketType: "bowled" },
  ],
];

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

export function MatchCentre({
  matchId = "demo",
  initialMatch = null,
  initialMatches = [],
  initialBalls = [],
  initialSummaries = [],
  initialChat = [],
  initialLeaderboard = [],
}: {
  matchId?: string;
  initialMatch?: MatchInfo | null;
  initialMatches?: MatchInfo[];
  initialBalls?: BallEvent[];
  initialSummaries?: InningsSummary[];
  initialChat?: ChatMessage[];
  initialLeaderboard?: LeaderboardEntry[];
}) {
  const router = useRouter();
  const showBrowserNotification = async (
    title: string,
    body: string,
    tag: string,
    url: string
  ) => {
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      Notification.permission !== "granted"
    ) {
      return;
    }
    try {
      if ("serviceWorker" in navigator) {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification(title, {
          body,
          icon: "/icon.svg",
          badge: "/icon.svg",
          tag,
          data: { url },
        });
        return;
      }
      new Notification(title, { body, icon: "/icon.svg", tag });
    } catch {
      // ignore browser notification display errors
    }
  };

  const pushEnabledRef = useRef(false);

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
  } = useMatchLive(matchId, initialMatch, initialBalls, {
    summaries: initialSummaries,
    chat: initialChat,
    leaderboard: initialLeaderboard,
    onLiveWicket: (ball, liveScorecard) => {
      const enabled =
        localStorage.getItem("krikbuzz:wicket-alerts") === "1" ||
        pushEnabledRef.current;
      if (!enabled) return;
      const inn = liveScorecard?.innings.find((i) => i.innings === ball.innings);
      const scoreStr = inn ? `${inn.runs}/${inn.wickets} (${inn.overs} ov)` : "";
      void showBrowserNotification(
        `WICKET! ${ball.battingTeam} ${scoreStr}`.trim(),
        `${ball.dismissedPlayer || ball.batsman} ${ball.wicketType || "out"} b ${ball.bowler}`,
        `wicket-${matchId}-${ball.seq}`,
        matchId === "demo" ? "/" : `/matches/${matchId}`
      );
    },
  });

  const [section, setSection] = useState<MatchSection>("summary");
  const [authOpen, setAuthOpen] = useState(false);
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [pushEnabled, setPushEnabled] = useState(false);
  pushEnabledRef.current = pushEnabled;
  const [pushStatusMsg, setPushStatusMsg] = useState<string | null>(null);
  const [allMatches, setAllMatches] = useState<MatchInfo[]>(initialMatches);
  const [simBusy, setSimBusy] = useState(false);

  useEffect(() => {
    const hasEnrichedMatches =
      initialMatches.length > 0 && initialMatches.every((m) => Boolean(m.scorecard));
    if (!hasEnrichedMatches) {
      fetch("/api/matches")
        .then((r) => (r.ok ? safeJson<{ matches?: MatchInfo[] }>(r) : null))
        .then((data) => {
          if (data?.matches) setAllMatches(data.matches);
        })
        .catch(() => {});
    }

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

    const savedAlerts =
      localStorage.getItem("krikbuzz:wicket-alerts") === "1" &&
      "Notification" in window &&
      Notification.permission === "granted";
    if (savedAlerts) setPushEnabled(true);

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker
        .register("/sw.js")
        .then(async (reg) => {
          const existing = await reg.pushManager
            ?.getSubscription()
            .catch(() => null);
          if (existing) {
            setPushEnabled(true);
            localStorage.setItem("krikbuzz:wicket-alerts", "1");
          }
          // Warm offline cache for current page, CSS/JS static bundles, and scorecard API
          if ("caches" in window && navigator.onLine) {
            const cache = await caches.open("krikbuzz-live-v4");
            const pageUrl = new URL(
              window.location.pathname + window.location.search,
              window.location.origin
            ).toString();
            const existingPage = await cache.match(pageUrl);
            if (!existingPage) {
              const htmlSnapshot = new Response(
                `<!DOCTYPE html>\n${document.documentElement.outerHTML}`,
                {
                  status: 200,
                  headers: { "Content-Type": "text/html; charset=utf-8" },
                }
              );
              await cache.put(pageUrl, htmlSnapshot.clone()).catch(() => {});
              if (window.location.pathname !== "/") {
                await cache.put("/", htmlSnapshot).catch(() => {});
              }
            }

            const assetUrls = new Set<string>([
              "/manifest.json",
              "/icon.svg",
              "/api/matches",
              `/api/matches/${encodeURIComponent(matchId)}`,
              `/api/matches/${encodeURIComponent(matchId)}/leaderboard`,
            ]);
            document
              .querySelectorAll<HTMLLinkElement>(
                'link[rel="stylesheet"], link[rel="icon"]'
              )
              .forEach((el) => {
                try {
                  const u = new URL(el.href, window.location.origin);
                  if (u.origin === window.location.origin) {
                    assetUrls.add(u.pathname + u.search);
                  }
                } catch {
                  // ignore
                }
              });
            document
              .querySelectorAll<HTMLScriptElement>("script[src]")
              .forEach((el) => {
                try {
                  const u = new URL(el.src, window.location.origin);
                  if (u.origin === window.location.origin) {
                    assetUrls.add(u.pathname + u.search);
                  }
                } catch {
                  // ignore
                }
              });
            await Promise.allSettled(
              Array.from(assetUrls).map((u) => cache.add(u))
            );
          }
        })
        .catch(() => {});
    }
  }, [matchId]);

  const handleAuthenticated = useCallback(
    (nextToken: string, nextUser: AuthUser) => {
      setToken(nextToken);
      setUser(nextUser);
      localStorage.setItem("krikbuzz:token", nextToken);
      localStorage.setItem("krikbuzz:user", JSON.stringify(nextUser));
    },
    []
  );

  const handleOpenAuth = useCallback(() => setAuthOpen(true), []);
  const handleCloseAuth = useCallback(() => setAuthOpen(false), []);
  const handlePredictionSubmitted = useCallback(() => {
    void refreshLeaderboard();
  }, [refreshLeaderboard]);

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
    if (typeof window === "undefined" || !("Notification" in window)) {
      setPushStatusMsg("Notifications are not supported in this browser.");
      return;
    }

    try {
      const reg =
        "serviceWorker" in navigator
          ? await navigator.serviceWorker.ready.catch(() => null)
          : null;
      const existing = reg
        ? await reg.pushManager?.getSubscription().catch(() => null)
        : null;

      if (pushEnabled || existing) {
        if (existing) {
          await fetch("/api/push/subscribe", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ endpoint: existing.endpoint }),
          }).catch(() => {});
          await existing.unsubscribe().catch(() => {});
        }
        localStorage.removeItem("krikbuzz:wicket-alerts");
        setPushEnabled(false);
        setPushStatusMsg("Wicket alerts turned off.");
        return;
      }

      const perm = await Notification.requestPermission();
      if (perm !== "granted") {
        setPushStatusMsg(
          "Notification permission blocked. Allow notifications in your browser site settings."
        );
        return;
      }

      let webPushRegistered = false;
      if (reg && "PushManager" in window) {
        try {
          const keyRes = await fetch("/api/push/subscribe");
          const keyData = await safeJson<{ publicKey?: string }>(keyRes);
          if (keyData?.publicKey) {
            const sub = await reg.pushManager.subscribe({
              userVisibleOnly: true,
              applicationServerKey: urlBase64ToUint8Array(
                keyData.publicKey
              ) as unknown as BufferSource,
            });
            const subJson = sub.toJSON();
            const saveRes = await fetch("/api/push/subscribe", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify(subJson),
            });
            webPushRegistered = saveRes.ok;
          }
        } catch {
          // Local browser profiles without external push transport still use live SW alerts
        }
      }

      localStorage.setItem("krikbuzz:wicket-alerts", "1");
      setPushEnabled(true);
      setPushStatusMsg(
        webPushRegistered
          ? "Wicket push alerts enabled."
          : "Wicket alerts enabled (live browser notifications)."
      );
      await showBrowserNotification(
        "Krikbuzz Live",
        "Wicket alerts are active for this match.",
        "krikbuzz-alerts-enabled",
        window.location.pathname
      );
    } catch {
      setPushStatusMsg("Could not configure push notifications.");
    }
  }

  const activeFormat: MatchFormat =
    match?.format ||
    allMatches.find((m) => m.id === matchId)?.format ||
    (matchId.startsWith("odi")
      ? "ODI"
      : matchId.startsWith("test")
        ? "TEST"
        : "T20");
  const formatMatches = allMatches.filter(
    (m) => (m.format || "T20") === activeFormat
  );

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
            <span className="w-20 shrink-0 rounded bg-[#00634c] py-0.5 text-center text-[11px] font-semibold">
              {connectionState === "live" && "Live"}
              {connectionState === "reconnecting" && "Updating..."}
              {connectionState === "offline" && "Offline"}
              {connectionState === "loading" && "Loading..."}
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
        {/* Format Sections: move between T20, ODI, and Test (3 matches per format) */}
        <section
          aria-label="Cricket format sections"
          className="mb-3 rounded-md border border-gray-300 bg-white"
        >
          <div className="grid grid-cols-3 divide-x divide-gray-200">
            {FORMAT_SECTIONS.map((fmt) => {
              const firstInFormat = allMatches.find(
                (m) => (m.format || "T20") === fmt.key
              );
              const isCurrent = activeFormat === fmt.key;
              return (
                <button
                  key={fmt.key}
                  type="button"
                  onClick={() => {
                    if (firstInFormat) {
                      router.push(
                        firstInFormat.id === "demo"
                          ? "/"
                          : `/matches/${firstInFormat.id}`
                      );
                    }
                  }}
                  disabled={!firstInFormat}
                  aria-current={isCurrent ? "page" : undefined}
                  className={`py-2 text-xs font-bold tracking-wide transition ${
                    isCurrent
                      ? "bg-[#007a5e] text-white"
                      : firstInFormat
                        ? "text-gray-700 hover:bg-gray-50"
                        : "cursor-not-allowed text-gray-400"
                  }`}
                >
                  {fmt.label}
                </button>
              );
            })}
          </div>

          {formatMatches.length > 0 && (
            <div className="grid grid-cols-1 divide-y divide-gray-200 border-t border-gray-200 bg-gray-50 text-xs sm:grid-cols-3 sm:divide-x sm:divide-y-0">
              {formatMatches.map((m) => {
                const isSelected = m.id === matchId;
                return (
                  <Link
                    key={m.id}
                    href={m.id === "demo" ? "/" : `/matches/${m.id}`}
                    className={`flex items-center justify-between gap-2 px-3 py-2 transition ${
                      isSelected
                        ? "bg-white font-bold text-[#007a5e]"
                        : "text-gray-700 hover:bg-white"
                    }`}
                  >
                    <span className="truncate">
                      {m.teamAShort} vs {m.teamBShort}
                    </span>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                        m.status === "live"
                          ? "border border-red-200 bg-red-50 text-red-700"
                          : "border border-gray-200 bg-gray-100 text-gray-600"
                      }`}
                    >
                      {m.status === "live"
                        ? "Live"
                        : m.scheduledAt
                          ? new Date(m.scheduledAt).toLocaleDateString(
                              undefined,
                              { month: "short", day: "numeric" }
                            )
                          : "Scheduled"}
                    </span>
                  </Link>
                );
              })}
            </div>
          )}
        </section>

        {user?.role === "admin" && (
          <div className="mb-3 flex flex-wrap items-center gap-2 rounded-md border border-gray-300 bg-white px-4 py-2.5 text-xs">
            <span className="font-bold uppercase tracking-wide text-gray-700">
              Match Scorer:
            </span>
            {SCORER_ACTIONS.map(([label, payload]) => (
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
            className="mb-3 flex items-center justify-between rounded-md border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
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
          <div className="mb-3 rounded-md border border-gray-300 bg-white px-4 py-2.5 text-xs text-gray-800">
            {pushStatusMsg}
          </div>
        )}

        {connectionState === "loading" && !match && (
          <div className="rounded-md border border-gray-300 bg-white p-4 text-sm text-gray-500">
            Loading match centre...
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
            <Scoreboard match={match} scorecard={scorecard} balls={balls} />

            {/* Match Sections: Summary | Scorecard | Commentary */}
            <div
              role="tablist"
              aria-label="Match view sections"
              className="grid grid-cols-3 divide-x divide-gray-200 overflow-hidden rounded-md border border-gray-300 bg-white"
            >
              {MATCH_SECTIONS.map((item) => {
                const isActive = section === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setSection(item.key)}
                    className={`py-2.5 text-xs font-bold tracking-wide transition focus:outline-2 focus:outline-offset-[-2px] focus:outline-[#007a5e] ${
                      isActive
                        ? "bg-[#007a5e] text-white"
                        : "text-gray-700 hover:bg-gray-50"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {section === "summary" && (
              <div
                role="tabpanel"
                aria-label="Summary"
                className="grid grid-cols-1 gap-4 lg:grid-cols-12"
              >
                <div className="space-y-4 lg:col-span-7">
                  <MatchSnapshotCard scorecard={scorecard} balls={balls} />
                  <InningsSummaryCard summaries={summaries} />
                  <ChatPanel
                    matchId={match.id}
                    messages={chat}
                    token={token}
                    user={user}
                    onRequireAuth={handleOpenAuth}
                  />
                </div>

                <div className="space-y-4 lg:col-span-5">
                  <PredictionsPanel
                    match={match}
                    scorecard={scorecard}
                    token={token}
                    user={user}
                    onRequireAuth={handleOpenAuth}
                    onPredictionSubmitted={handlePredictionSubmitted}
                  />
                  <AskMatch matchId={match.id} />
                  <Leaderboard
                    entries={leaderboard}
                    currentUserId={user?.id}
                  />
                </div>
              </div>
            )}

            {section === "scorecard" && (
              <div role="tabpanel" aria-label="Scorecard">
                <FullScorecard
                  match={match}
                  scorecard={scorecard}
                  balls={balls}
                />
              </div>
            )}

            {section === "commentary" && (
              <div role="tabpanel" aria-label="Commentary">
                <BallFeed balls={balls} />
              </div>
            )}
          </div>
        )}
      </main>

      <AuthModal
        open={authOpen}
        onClose={handleCloseAuth}
        onAuthenticated={handleAuthenticated}
      />
    </div>
  );
}
