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
