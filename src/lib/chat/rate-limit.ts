import { getMatchPubSub } from "@/lib/ws/pubsub";

const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;

const globalForRate = globalThis as unknown as {
  __krikbuzzChatRateMap?: Map<string, number[]>;
};

function getMemoryMap(): Map<string, number[]> {
  if (!globalForRate.__krikbuzzChatRateMap) {
    globalForRate.__krikbuzzChatRateMap = new Map();
  }
  return globalForRate.__krikbuzzChatRateMap;
}

export async function checkChatRateLimit(
  key: string,
  consume = true
): Promise<{ allowed: boolean; remaining: number; retryAfterSeconds: number }> {
  const now = Date.now();
  const windowStart = now - WINDOW_MS;
  const redis = getMatchPubSub().getRedisClient();

  if (redis) {
    const redisKey = `krikbuzz:ratelimit:chat:${key}`;
    try {
      await redis.zremrangebyscore(redisKey, 0, windowStart);
      const count = await redis.zcard(redisKey);
      if (count >= MAX_MESSAGES) {
        const oldest = await redis.zrange(redisKey, 0, 0, "WITHSCORES");
        const oldestTs = oldest.length >= 2 ? Number(oldest[1]) : now;
        const retryMs = Math.max(1000, oldestTs + WINDOW_MS - now);
        return {
          allowed: false,
          remaining: 0,
          retryAfterSeconds: Math.ceil(retryMs / 1000),
        };
      }
      if (consume) {
        const member = `${now}-${Math.random().toString(36).slice(2, 8)}`;
        await redis.zadd(redisKey, now, member);
        await redis.pexpire(redisKey, WINDOW_MS + 1000);
      }
      return {
        allowed: true,
        remaining: Math.max(0, MAX_MESSAGES - (count + (consume ? 1 : 0))),
        retryAfterSeconds: 0,
      };
    } catch {
      // Fall back to in-memory window if Redis command fails
    }
  }

  const map = getMemoryMap();
  const timestamps = (map.get(key) || []).filter((ts) => ts > windowStart);

  if (timestamps.length >= MAX_MESSAGES) {
    const oldestTs = timestamps[0];
    const retryMs = Math.max(1000, oldestTs + WINDOW_MS - now);
    map.set(key, timestamps);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.ceil(retryMs / 1000),
    };
  }

  if (consume) {
    timestamps.push(now);
  }
  map.set(key, timestamps);
  return {
    allowed: true,
    remaining: Math.max(0, MAX_MESSAGES - timestamps.length),
    retryAfterSeconds: 0,
  };
}
