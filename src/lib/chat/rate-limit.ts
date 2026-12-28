import {
  checkSlidingWindowRateLimit,
  type RateLimitResult,
} from "@/lib/rate-limit";

const WINDOW_MS = 10_000;
const MAX_MESSAGES = 5;

export async function checkChatRateLimit(
  key: string,
  consume = true
): Promise<RateLimitResult> {
  return checkSlidingWindowRateLimit(
    `chat:${key}`,
    MAX_MESSAGES,
    WINDOW_MS,
    consume
  );
}
