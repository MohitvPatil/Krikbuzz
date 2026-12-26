import type { IncomingMessage } from "node:http";
import type { WebSocket } from "ws";
import type {
  BallEvent,
  ChatMessage,
  InningsSummary,
  LeaderboardEntry,
  MatchScorecard,
} from "@/lib/cricket/types";
import { getRepository } from "@/lib/db";
import { getMatchPubSub } from "./pubsub";

export type WsOutboundEvent =
  | {
      type: "ball";
      seq: number;
      matchId: string;
      ball: BallEvent;
      scorecard: MatchScorecard;
    }
  | {
      type: "commentary";
      matchId: string;
      seq: number;
      ballId: string;
      commentary: string;
    }
  | {
      type: "chat";
      matchId: string;
      message: ChatMessage;
    }
  | {
      type: "leaderboard";
      matchId: string;
      leaderboard: LeaderboardEntry[];
    }
  | {
      type: "innings_summary";
      matchId: string;
      summary: InningsSummary;
    }
  | {
      type: "cycle_reset";
      matchId: string;
      cycleId: number;
      scorecard: MatchScorecard;
    };

interface ClientSession {
  ws: WebSocket;
  matchId: string;
  replaying: boolean;
  lastSentSeq: number;
  pendingQueue: WsOutboundEvent[];
}

const globalForHub = globalThis as unknown as {
  __krikbuzzWsHub?: WsHub;
};

export class WsHub {
  private clientsByMatch = new Map<string, Set<ClientSession>>();
  private unsubscribeBus: (() => void) | null = null;
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private started = false;

  async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    const pubsub = getMatchPubSub();
    await pubsub.init();

    this.unsubscribeBus = pubsub.subscribe((matchId, payload) => {
      let event: WsOutboundEvent;
      try {
        event = JSON.parse(payload) as WsOutboundEvent;
      } catch {
        return;
      }
      this.dispatchLocal(matchId, event);
    });

    this.heartbeatTimer = setInterval(() => {
      for (const set of this.clientsByMatch.values()) {
        for (const client of set) {
          if (client.ws.readyState === 1) {
            client.ws.ping();
          }
        }
      }
    }, 25_000);
    this.heartbeatTimer.unref();
  }

  async publishEvent(matchId: string, event: WsOutboundEvent): Promise<void> {
    await this.start();
    await getMatchPubSub().publish(matchId, event);
  }

  private dispatchLocal(matchId: string, event: WsOutboundEvent): void {
    const clients = this.clientsByMatch.get(matchId);
    if (!clients || clients.size === 0) return;

    const serialized = JSON.stringify(event);
    for (const client of clients) {
      if (client.ws.readyState !== 1) continue;

      if (client.replaying) {
        client.pendingQueue.push(event);
        continue;
      }

      if (event.type === "ball") {
        if (event.seq <= client.lastSentSeq) continue;
        client.lastSentSeq = event.seq;
      }

      client.ws.send(serialized);
    }
  }

  async handleConnection(ws: WebSocket, req: IncomingMessage): Promise<void> {
    await this.start();

    const parsedUrl = new URL(req.url || "/", "http://localhost");
    const matchId = parsedUrl.searchParams.get("matchId")?.trim() || "demo";
    const rawSince = Number(parsedUrl.searchParams.get("since") ?? 0);
    const since =
      Number.isFinite(rawSince) && rawSince >= 0 ? Math.floor(rawSince) : 0;

    const session: ClientSession = {
      ws,
      matchId,
      replaying: true,
      lastSentSeq: since,
      pendingQueue: [],
    };

    let set = this.clientsByMatch.get(matchId);
    if (!set) {
      set = new Set();
      this.clientsByMatch.set(matchId, set);
    }
    set.add(session);

    const cleanup = () => {
      const currentSet = this.clientsByMatch.get(matchId);
      if (currentSet) {
        currentSet.delete(session);
        if (currentSet.size === 0) {
          this.clientsByMatch.delete(matchId);
        }
      }
    };

    ws.on("close", cleanup);
    ws.on("error", cleanup);

    try {
      const repo = getRepository();
      const match = await repo.getMatchById(matchId);
      if (!match) {
        if (ws.readyState === 1) {
          ws.send(JSON.stringify({ type: "error", message: "Match not found" }));
          ws.close(1008, "Match not found");
        }
        return;
      }

      // Replay missed balls for the active cycle strictly in seq order while live events buffer
      const missedBalls = (await repo.getBallsSince(matchId, since)).filter(
        (b) => b.cycleId === match.currentCycle
      );
      for (const ball of missedBalls) {
        if (ws.readyState !== 1) return;
        if (ball.seq > session.lastSentSeq) {
          ws.send(
            JSON.stringify({
              type: "ball",
              seq: ball.seq,
              matchId,
              ball,
            })
          );
          session.lastSentSeq = ball.seq;
        }
      }

      // Drain buffered live events in order, deduplicating balls by seq
      while (session.pendingQueue.length > 0) {
        if (ws.readyState !== 1) return;
        const queued = session.pendingQueue.shift()!;
        if (queued.type === "ball") {
          if (queued.seq <= session.lastSentSeq) continue;
          session.lastSentSeq = queued.seq;
        }
        ws.send(JSON.stringify(queued));
      }

      session.replaying = false;
    } catch (err) {
      console.error("WS replay error:", err);
      session.replaying = false;
      if (ws.readyState === 1) {
        ws.send(
          JSON.stringify({ type: "error", message: "Failed to replay match feed" })
        );
      }
    }
  }

  getConnectedCount(matchId?: string): number {
    if (matchId) {
      return this.clientsByMatch.get(matchId)?.size ?? 0;
    }
    let total = 0;
    for (const set of this.clientsByMatch.values()) {
      total += set.size;
    }
    return total;
  }

  async stop(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.unsubscribeBus) {
      this.unsubscribeBus();
      this.unsubscribeBus = null;
    }
    for (const set of this.clientsByMatch.values()) {
      for (const client of set) {
        client.ws.close(1001, "Server shutting down");
      }
    }
    this.clientsByMatch.clear();
    await getMatchPubSub().close();
    this.started = false;
  }
}

export function getWsHub(): WsHub {
  if (!globalForHub.__krikbuzzWsHub) {
    globalForHub.__krikbuzzWsHub = new WsHub();
  }
  return globalForHub.__krikbuzzWsHub;
}
