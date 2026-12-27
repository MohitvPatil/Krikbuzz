"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { computeScorecard } from "@/lib/cricket/engine";
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchInfo,
  MatchScorecard,
} from "@/lib/cricket/types";
import { safeJson } from "@/lib/safe-json";

export type ConnectionState =
  | "loading"
  | "live"
  | "reconnecting"
  | "offline"
  | "error";

interface CachedSnapshot {
  match: MatchInfo;
  scorecard: MatchScorecard | null;
  balls: BallEvent[];
  summaries: InningsSummary[];
  lastSeq: number;
  cachedAt: string;
}

export function useMatchLive(
  matchId: string,
  initialMatch: MatchInfo | null = null,
  initialBalls: BallEvent[] = [],
  initialExtras?: {
    summaries?: InningsSummary[];
    chat?: ChatMessage[];
    leaderboard?: LeaderboardEntry[];
    onLiveWicket?: (ball: BallEvent, scorecard?: MatchScorecard) => void;
  }
) {
  const [match, setMatch] = useState<MatchInfo | null>(initialMatch);
  const [scorecard, setScorecard] = useState<MatchScorecard | null>(
    initialMatch?.scorecard ?? null
  );
  const [balls, setBalls] = useState<BallEvent[]>(initialBalls);
  const [chat, setChat] = useState<ChatMessage[]>(initialExtras?.chat ?? []);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>(
    initialExtras?.leaderboard ?? []
  );
  const [summaries, setSummaries] = useState<InningsSummary[]>(
    initialExtras?.summaries ?? []
  );
  const [connectionState, setConnectionState] =
    useState<ConnectionState>("loading");
  const [isOfflineCache, setIsOfflineCache] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const lastSeqRef = useRef<number>(
    initialBalls.length > 0 ? initialBalls[initialBalls.length - 1].seq : 0
  );
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const unmountedRef = useRef(false);
  const wsFailCountRef = useRef(0);
  const onLiveWicketRef = useRef(initialExtras?.onLiveWicket);
  onLiveWicketRef.current = initialExtras?.onLiveWicket;

  const cacheKey = `krikbuzz:snapshot:${matchId}`;

  const persistSnapshot = useCallback(
    (
      nextMatch: MatchInfo | null,
      nextScorecard: MatchScorecard | null,
      nextBalls: BallEvent[],
      nextSummaries: InningsSummary[]
    ) => {
      if (!nextMatch || typeof window === "undefined") return;
      try {
        const snapshot: CachedSnapshot = {
          match: nextMatch,
          scorecard: nextScorecard,
          balls: nextBalls.slice(-120),
          summaries: nextSummaries,
          lastSeq: lastSeqRef.current,
          cachedAt: new Date().toISOString(),
        };
        localStorage.setItem(cacheKey, JSON.stringify(snapshot));
      } catch {
        // ignore storage quota errors
      }
    },
    [cacheKey]
  );

  const loadInitialState = useCallback(async () => {
    try {
      const [matchRes, lbRes] = await Promise.all([
        fetch(`/api/matches/${encodeURIComponent(matchId)}`),
        fetch(`/api/matches/${encodeURIComponent(matchId)}/leaderboard`),
      ]);

      if (!matchRes.ok) {
        throw new Error(`Match lookup failed (${matchRes.status})`);
      }

      const matchData = await safeJson<{
        match: MatchInfo;
        balls?: BallEvent[];
        summaries?: InningsSummary[];
        chat?: ChatMessage[];
      }>(matchRes);
      if (!matchData?.match) {
        throw new Error("Invalid match payload");
      }
      const loadedMatch: MatchInfo = matchData.match;
      const loadedScorecard: MatchScorecard | null =
        matchData.match?.scorecard ?? null;
      const loadedBalls: BallEvent[] = matchData.balls ?? [];
      const loadedSummaries: InningsSummary[] = matchData.summaries ?? [];
      const loadedChat: ChatMessage[] = matchData.chat ?? [];

      if (loadedBalls.length > 0) {
        lastSeqRef.current = loadedBalls[loadedBalls.length - 1].seq;
      } else if (loadedMatch.lastSeq) {
        lastSeqRef.current = loadedMatch.lastSeq;
      }

      setMatch(loadedMatch);
      setScorecard(loadedScorecard);
      setBalls(loadedBalls);
      setSummaries(loadedSummaries);
      setChat(loadedChat);
      setIsOfflineCache(false);
      setError(null);

      if (lbRes.ok) {
        const lbData = await safeJson<{ leaderboard?: LeaderboardEntry[] }>(
          lbRes
        );
        if (lbData) {
          setLeaderboard(lbData.leaderboard ?? []);
        }
      }

      persistSnapshot(loadedMatch, loadedScorecard, loadedBalls, loadedSummaries);
      return true;
    } catch (err) {
      // Attempt offline cached scorecard fallback
      if (typeof window !== "undefined") {
        const raw = localStorage.getItem(cacheKey);
        if (raw) {
          try {
            const cached = JSON.parse(raw) as CachedSnapshot;
            setMatch(cached.match);
            setScorecard(cached.scorecard);
            setBalls(cached.balls);
            setSummaries(cached.summaries || []);
            lastSeqRef.current = cached.lastSeq || 0;
            setIsOfflineCache(true);
            setConnectionState("offline");
            setError(null);
            return false;
          } catch {
            // ignore corrupted cache
          }
        }
      }
      setError((err as Error).message || "Failed to load match");
      setConnectionState("error");
      return false;
    }
  }, [cacheKey, matchId, persistSnapshot]);

  const connectSocket = useCallback(() => {
    if (unmountedRef.current || typeof window === "undefined") return;
    if (!navigator.onLine) {
      setConnectionState("offline");
      setIsOfflineCache(true);
      return;
    }

    if (wsRef.current && wsRef.current.readyState <= 1) {
      wsRef.current.close();
    }

    const proto = window.location.protocol === "https:" ? "wss:" : "ws:";
    const wsUrl = `${proto}//${window.location.host}/ws?matchId=${encodeURIComponent(
      matchId
    )}&since=${lastSeqRef.current}`;

    const ws = new WebSocket(wsUrl);
    wsRef.current = ws;

    ws.onopen = () => {
      if (unmountedRef.current) return;
      wsFailCountRef.current = 0;
      setConnectionState("live");
      setIsOfflineCache(false);
    };

    ws.onmessage = (ev) => {
      if (unmountedRef.current) return;
      try {
        const msg = JSON.parse(ev.data as string);

        if (msg.type === "ball" && msg.ball) {
          const incoming: BallEvent = msg.ball;
          const prevSeq = lastSeqRef.current;
          if (incoming.seq > prevSeq) {
            lastSeqRef.current = incoming.seq;
            const ageMs = Date.now() - new Date(incoming.createdAt).getTime();
            if (incoming.isWicket && Number.isFinite(ageMs) && ageMs < 30_000) {
              onLiveWicketRef.current?.(incoming, msg.scorecard);
            }
          }
          setBalls((prev) => {
            if (prev.some((b) => b.seq === incoming.seq)) return prev;
            const next =
              prev.length > 0 && prev[0].cycleId !== incoming.cycleId
                ? [incoming]
                : [...prev, incoming].sort((a, b) => a.seq - b.seq);
            return next;
          });
          if (msg.scorecard) {
            setScorecard(msg.scorecard);
          }
        } else if (msg.type === "commentary") {
          setBalls((prev) =>
            prev.map((b) =>
              b.seq === msg.seq || b.id === msg.ballId
                ? { ...b, commentary: msg.commentary }
                : b
            )
          );
        } else if (msg.type === "chat" && msg.message) {
          setChat((prev) => {
            if (prev.some((m) => m.id === msg.message.id)) return prev;
            return [...prev.slice(-99), msg.message];
          });
        } else if (msg.type === "leaderboard" && Array.isArray(msg.leaderboard)) {
          setLeaderboard(msg.leaderboard);
        } else if (msg.type === "innings_summary" && msg.summary) {
          setSummaries((prev) => {
            const filtered = prev.filter(
              (s) =>
                !(
                  s.cycleId === msg.summary.cycleId &&
                  s.innings === msg.summary.innings
                )
            );
            return [...filtered, msg.summary].sort(
              (a, b) => a.innings - b.innings
            );
          });
        } else if (msg.type === "cycle_reset") {
          setBalls([]);
          setSummaries([]);
          if (msg.scorecard) setScorecard(msg.scorecard);
          setMatch((prev) =>
            prev ? { ...prev, currentCycle: msg.cycleId } : prev
          );
        }
      } catch {
        // ignore malformed WS frame
      }
    };

    ws.onclose = () => {
      if (unmountedRef.current) return;
      wsFailCountRef.current += 1;
      if (!navigator.onLine || wsFailCountRef.current >= 2) {
        setConnectionState("offline");
        setIsOfflineCache(true);
      } else {
        setConnectionState("reconnecting");
      }
      reconnectTimerRef.current = setTimeout(() => {
        connectSocket();
      }, wsFailCountRef.current >= 2 ? 4000 : 1500);
    };

    ws.onerror = () => {
      ws.close();
    };
  }, [matchId]);

  useEffect(() => {
    unmountedRef.current = false;
    void loadInitialState().then((onlineOk) => {
      if (onlineOk && !unmountedRef.current) {
        connectSocket();
      }
    });

    const handleOnline = () => {
      setIsOfflineCache(false);
      setConnectionState("reconnecting");
      void loadInitialState().then(() => connectSocket());
    };
    const handleOffline = () => {
      setConnectionState("offline");
      setIsOfflineCache(true);
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      unmountedRef.current = true;
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      if (reconnectTimerRef.current) clearTimeout(reconnectTimerRef.current);
      if (wsRef.current) wsRef.current.close();
    };
  }, [connectSocket, loadInitialState]);

  // Keep scorecard derived from active cycle balls (e.g., after WS reconnect replay)
  useEffect(() => {
    if (!match || balls.length === 0) return;
    setScorecard((prev) => {
      const computed = computeScorecard(match, balls);
      if (
        prev &&
        prev.cycleId === computed.cycleId &&
        prev.lastBallSeq === computed.lastBallSeq
      ) {
        return prev;
      }
      return computed;
    });
  }, [balls, match]);

  // Keep offline snapshot fresh whenever scorecard updates
  useEffect(() => {
    persistSnapshot(match, scorecard, balls, summaries);
  }, [balls, match, persistSnapshot, scorecard, summaries]);

  const refreshLeaderboard = useCallback(async () => {
    try {
      const res = await fetch(
        `/api/matches/${encodeURIComponent(matchId)}/leaderboard`
      );
      if (res.ok) {
        const data = await safeJson<{ leaderboard?: LeaderboardEntry[] }>(res);
        if (data) setLeaderboard(data.leaderboard ?? []);
      }
    } catch {
      // ignore offline
    }
  }, [matchId]);

  return {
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
    retry: () => {
      setConnectionState("loading");
      void loadInitialState().then((ok) => {
        if (ok) connectSocket();
      });
    },
  };
}
