import { NextResponse } from "next/server";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

const globalForRate = globalThis as unknown as {
  __krikbuzzRateLimitMap?: Map<string, number[]>;
};

function getRateMap(): Map<string, number[]> {
  if (!globalForRate.__krikbuzzRateLimitMap) {
    globalForRate.__krikbuzzRateLimitMap = new Map();
  }
  return globalForRate.__krikbuzzRateLimitMap;
}

function pruneStaleBuckets(
  map: Map<string, number[]>,
  now: number,
  maxWindowMs: number
): void {
  if (map.size < 500) return;
  for (const [k, list] of map.entries()) {
    const active = list.filter((ts) => now - ts < maxWindowMs);
    if (active.length === 0) {
      map.delete(k);
    } else if (active.length !== list.length) {
      map.set(k, active);
    }
  }
}

export function checkSlidingWindowRateLimit(
  key: string,
  maxRequests: number,
  windowMs: number,
  consume = true
): RateLimitResult {
  const now = Date.now();
  const windowStart = now - windowMs;
  const map = getRateMap();
  pruneStaleBuckets(map, now, Math.max(windowMs, 60_000));

  const timestamps = (map.get(key) || []).filter((ts) => ts > windowStart);

  if (timestamps.length >= maxRequests) {
    const oldestTs = timestamps[0];
    const retryMs = Math.max(1000, oldestTs + windowMs - now);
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
    remaining: Math.max(0, maxRequests - timestamps.length),
    retryAfterSeconds: 0,
  };
}

export function getClientIp(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) return first;
  }
  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;
  return "local";
}

export function rateLimitResponse(
  message: string,
  retryAfterSeconds: number
): NextResponse {
  return NextResponse.json(
    { error: message },
    {
      status: 429,
      headers: { "Retry-After": String(retryAfterSeconds) },
    }
  );
}
