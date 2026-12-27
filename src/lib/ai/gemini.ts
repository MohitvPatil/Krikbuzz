import { GoogleGenAI } from "@google/genai";
import { loadEnvFiles } from "@/lib/env";

loadEnvFiles();

const globalForGemini = globalThis as unknown as {
  __krikbuzzGemini?: GoogleGenAI;
  __krikbuzzGeminiTimestamps?: number[];
  __krikbuzzGeminiCooldownUntil?: number;
  __krikbuzzGeminiLastBgAt?: number;
  __krikbuzzGeminiLastWarnAt?: Map<string, number>;
};

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== "your_gemini_api_key");
}

export function getGeminiModel(): string {
  return process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
}

export function getGeminiClient(): GoogleGenAI | null {
  if (!isGeminiConfigured()) return null;
  if (!globalForGemini.__krikbuzzGemini) {
    globalForGemini.__krikbuzzGemini = new GoogleGenAI({
      apiKey: process.env.GEMINI_API_KEY!.trim(),
    });
  }
  return globalForGemini.__krikbuzzGemini;
}

/**
 * Reserves a Gemini API call slot under the configured RPM budget (default 15 RPM free tier).
 * Background commentary is capped below the limit so interactive Ask/Moderation retain headroom.
 */
export function tryAcquireGeminiSlot(
  priority: "interactive" | "background"
): boolean {
  const now = Date.now();
  if (
    globalForGemini.__krikbuzzGeminiCooldownUntil &&
    now < globalForGemini.__krikbuzzGeminiCooldownUntil
  ) {
    return false;
  }

  const rpmLimit = Math.max(
    1,
    Number(process.env.GEMINI_RPM_LIMIT || 15) || 15
  );
  const windowMs = 60_000;
  const timestamps = (globalForGemini.__krikbuzzGeminiTimestamps ?? []).filter(
    (t) => now - t < windowMs
  );

  if (priority === "background") {
    // Reserve generous RPM headroom for interactive Ask the Match & chat moderation
    const reserved = rpmLimit >= 12 ? 8 : Math.max(1, Math.floor(rpmLimit / 2));
    const bgCap = Math.max(1, rpmLimit - reserved);
    if (timestamps.length >= bgCap) {
      globalForGemini.__krikbuzzGeminiTimestamps = timestamps;
      return false;
    }

    const minBgIntervalMs = rpmLimit <= 20 ? 10_000 : 1000;
    const lastBgAt = globalForGemini.__krikbuzzGeminiLastBgAt ?? 0;
    if (now - lastBgAt < minBgIntervalMs) {
      globalForGemini.__krikbuzzGeminiTimestamps = timestamps;
      return false;
    }
    globalForGemini.__krikbuzzGeminiLastBgAt = now;
  } else if (timestamps.length >= rpmLimit) {
    globalForGemini.__krikbuzzGeminiTimestamps = timestamps;
    return false;
  }

  timestamps.push(now);
  globalForGemini.__krikbuzzGeminiTimestamps = timestamps;
  return true;
}

export function parseGeminiJson<T>(raw: string | undefined): T | null {
  if (!raw) return null;
  let cleaned = raw.trim();
  if (cleaned.startsWith("```")) {
    cleaned = cleaned
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "")
      .trim();
  }
  try {
    return JSON.parse(cleaned) as T;
  } catch {
    return null;
  }
}

export async function withGeminiTimeout<T>(
  timeoutMs: number,
  fn: (signal: AbortSignal) => Promise<T>
): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fn(controller.signal);
  } finally {
    clearTimeout(timeout);
  }
}

function shouldLogWarn(key: string, minIntervalMs = 60_000): boolean {
  if (!globalForGemini.__krikbuzzGeminiLastWarnAt) {
    globalForGemini.__krikbuzzGeminiLastWarnAt = new Map();
  }
  const now = Date.now();
  const prev = globalForGemini.__krikbuzzGeminiLastWarnAt.get(key) ?? 0;
  if (now - prev < minIntervalMs) return false;
  globalForGemini.__krikbuzzGeminiLastWarnAt.set(key, now);
  return true;
}

export function handleGeminiError(label: string, err: unknown): void {
  const status = (err as { status?: number })?.status;
  const name = (err as { name?: string })?.name;
  const msg = (err as Error)?.message || String(err);

  const isRateLimit =
    status === 429 ||
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED");

  if (isRateLimit) {
    let cooldownMs = 35_000;
    const retryMatch =
      msg.match(/retry in\s+([\d.]+)s/i) ||
      msg.match(/"retryDelay"\s*:\s*"(\d+)s"/i);
    if (retryMatch) {
      const parsedSec = Number(retryMatch[1]);
      if (Number.isFinite(parsedSec) && parsedSec > 0) {
        cooldownMs = Math.min(120_000, Math.ceil(parsedSec * 1000) + 1000);
      }
    }
    globalForGemini.__krikbuzzGeminiCooldownUntil = Date.now() + cooldownMs;
    if (shouldLogWarn(`${label}:429`, 30_000)) {
      console.warn(
        `[${label}] Gemini rate limit (429); pausing AI calls for ${Math.ceil(
          cooldownMs / 1000
        )}s.`
      );
    }
    return;
  }

  if (status === 503 || msg.includes("UNAVAILABLE")) {
    globalForGemini.__krikbuzzGeminiCooldownUntil = Date.now() + 15_000;
    if (shouldLogWarn(`${label}:503`, 30_000)) {
      console.warn(`[${label}] Gemini temporarily unavailable (503); using fallback.`);
    }
    return;
  }

  if (
    name === "AbortError" ||
    msg.toLowerCase().includes("aborted") ||
    msg.toLowerCase().includes("timed out")
  ) {
    if (shouldLogWarn(`${label}:timeout`, 60_000)) {
      console.warn(`[${label}] Gemini request timed out; using deterministic fallback.`);
    }
    return;
  }

  console.warn(`[${label}] Gemini error, using fallback:`, msg.slice(0, 220));
}
