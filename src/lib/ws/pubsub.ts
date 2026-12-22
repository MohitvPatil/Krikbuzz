import { EventEmitter } from "node:events";
import Redis from "ioredis";

export type MatchBusHandler = (matchId: string, payload: string) => void;

const CHANNEL_PREFIX = "krikbuzz:match:";

const globalForPubSub = globalThis as unknown as {
  __krikbuzzPubSub?: MatchPubSub;
};

export class MatchPubSub {
  private localBus = new EventEmitter();
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private redisReady = false;
  private initStarted = false;

  constructor() {
    this.localBus.setMaxListeners(1000);
  }

  async init(): Promise<void> {
    if (this.initStarted) return;
    this.initStarted = true;

    const redisUrl = process.env.REDIS_URL?.trim();
    if (!redisUrl) {
      return;
    }

    try {
      const pub = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
      });
      const sub = new Redis(redisUrl, {
        lazyConnect: true,
        maxRetriesPerRequest: 2,
        enableReadyCheck: true,
        retryStrategy: (times) => (times > 3 ? null : Math.min(times * 200, 1000)),
      });

      pub.on("error", (err) => {
        if (this.redisReady) {
          console.warn("[Redis pub] error:", err.message);
        }
      });
      sub.on("error", (err) => {
        if (this.redisReady) {
          console.warn("[Redis sub] error:", err.message);
        }
      });

      await Promise.all([pub.connect(), sub.connect()]);
      await sub.psubscribe(`${CHANNEL_PREFIX}*`);

      sub.on("pmessage", (_pattern, channel, message) => {
        const matchId = channel.slice(CHANNEL_PREFIX.length);
        this.localBus.emit("event", matchId, message);
      });

      this.pub = pub;
      this.sub = sub;
      this.redisReady = true;
      console.log("[Krikbuzz PubSub] Connected to Redis:", redisUrl);
    } catch (err) {
      console.warn(
        "[Krikbuzz PubSub] Redis unavailable, falling back to in-memory bus:",
        (err as Error).message
      );
      this.pub?.disconnect();
      this.sub?.disconnect();
      this.pub = null;
      this.sub = null;
      this.redisReady = false;
    }
  }

  isRedisActive(): boolean {
    return this.redisReady;
  }

  getRedisClient(): Redis | null {
    return this.redisReady ? this.pub : null;
  }

  subscribe(handler: MatchBusHandler): () => void {
    this.localBus.on("event", handler);
    return () => {
      this.localBus.off("event", handler);
    };
  }

  async publish(matchId: string, event: unknown): Promise<void> {
    const payload = JSON.stringify(event);
    if (this.redisReady && this.pub) {
      await this.pub.publish(`${CHANNEL_PREFIX}${matchId}`, payload);
      return;
    }
    this.localBus.emit("event", matchId, payload);
  }

  async close(): Promise<void> {
    if (this.sub) {
      await this.sub.quit().catch(() => {});
      this.sub = null;
    }
    if (this.pub) {
      await this.pub.quit().catch(() => {});
      this.pub = null;
    }
    this.redisReady = false;
  }
}

export function getMatchPubSub(): MatchPubSub {
  if (!globalForPubSub.__krikbuzzPubSub) {
    globalForPubSub.__krikbuzzPubSub = new MatchPubSub();
  }
  return globalForPubSub.__krikbuzzPubSub;
}
