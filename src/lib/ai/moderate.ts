import {
  getGeminiClient,
  getGeminiModel,
  handleGeminiError,
  parseGeminiJson,
  tryAcquireGeminiSlot,
  withGeminiTimeout,
} from "./gemini";

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

const LEET_MAP: Record<string, string> = {
  "0": "o",
  "1": "i",
  "3": "e",
  "4": "a",
  "5": "s",
  "7": "t",
  "@": "a",
  "$": "s",
  "!": "i",
};

/**
 * Normalizes obfuscated text (zero-width chars, accents, leetspeak, repeated letters)
 * so harsh words disguised as "f*ck", "sh1t", "b.i.t.c.h", or "fuuuuck" are caught.
 */
export function normalizeChatForModeration(input: string): {
  spaced: string;
  collapsed: string;
} {
  const stripped = input
    .normalize("NFKD")
    .replace(/[\u0300-\u036f\u200B-\u200D\uFEFF]/g, "")
    .toLowerCase();

  let decoded = "";
  for (const ch of stripped) {
    decoded += LEET_MAP[ch] ?? ch;
  }

  // Collapse runs of 3+ identical letters -> 1 (e.g. fuuuuck -> fuck, shiiit -> shit)
  const deduped = decoded.replace(/([a-z])\1{2,}/g, "$1");
  const spaced = deduped.replace(/[^a-z0-9]+/g, " ").trim();
  const collapsed = deduped.replace(/[^a-z0-9]+/g, "");
  return { spaced, collapsed };
}

// Comprehensive deterministic filter for profanity, slurs, insults, threats, and Hindi/Hinglish abuse
const SPACED_BLOCKED_PATTERNS: RegExp[] = [
  /\b(f+u+c+k+\w*|sh+i+t+\w*|b+i+t+c+h+\w*|a+s+s+h+o+l+e+\w*|c+u+n+t+\w*|b+a+s+t+a+r+d+\w*|d+i+c+k+\w*|p+u+s+s+y+|w+h+o+r+e+\w*|s+l+u+t+\w*)\b/i,
  /\b(motherfucker\w*|cocksucker\w*|jackass\w*|dumbass\w*|dipshit\w*|bullshit\w*)\b/i,
  /\b(idiot\w*|moron\w*|loser\w*|scum\w*|trash|pathetic|jerk\w*|stupid|dumb|shut\s+up|stfu|gtfo|wtf)\b/i,
  /\b(n+i+g+g+\w*|f+a+g+g?o?t*\w*|r+e+t+a+r+d+\w*)\b/i,
  /\b(chutiya\w*|chu+tiy+a*|madarchod\w*|behenchod\w*|bhenchod\w*|bhosdike\w*|bsdk|gandu\w*|harami\w*|kamina\w*|kamine\w*|randi\w*|lodu\w*|lauda\w*|gaand\w*|mc|bc)\b/i,
  /\b(k+i+l+l+\s+(your)?self|k+y+s+|r+a+p+e+|go\s+die|hope\s+you\s+die)\b/i,
  /(kill\s+them|bomb\s+the\s+stadium|shoot\s+the)/i,
];

// Detects symbol/space-separated evasions like "f u c k" or "b.i.t.c.h"
const COLLAPSED_BLOCKED_TOKENS: string[] = [
  "fuck",
  "shit",
  "bitch",
  "asshole",
  "motherfucker",
  "bastard",
  "cunt",
  "whore",
  "chutiya",
  "madarchod",
  "behenchod",
  "bhenchod",
  "bhosdike",
  "gandu",
  "killyourself",
];

// Clearly benign cricket cheering / reactions skip Gemini to save tokens (0 AI tokens)
const OBVIOUSLY_SAFE_PATTERN =
  /^[a-z0-9\s.,!?'"()+#&:-]{1,90}$/i;

const globalForModCache = globalThis as unknown as {
  __krikbuzzModCache?: Map<string, ModerationResult>;
};

function getModCache(): Map<string, ModerationResult> {
  if (!globalForModCache.__krikbuzzModCache) {
    globalForModCache.__krikbuzzModCache = new Map();
  }
  return globalForModCache.__krikbuzzModCache;
}

export async function moderateChatText(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: "Message cannot be empty." };
  }

  // Reject URL/phishing link spam in live fan chat
  if (/https?:\/\/|www\./i.test(trimmed)) {
    return {
      allowed: false,
      reason: "Links are not allowed in live fan chat.",
    };
  }

  const { spaced, collapsed } = normalizeChatForModeration(trimmed);

  for (const pattern of SPACED_BLOCKED_PATTERNS) {
    if (pattern.test(spaced) || pattern.test(trimmed)) {
      return {
        allowed: false,
        reason: "Message violates community guidelines (harsh or abusive language).",
      };
    }
  }

  for (const token of COLLAPSED_BLOCKED_TOKENS) {
    if (collapsed.includes(token)) {
      return {
        allowed: false,
        reason: "Message violates community guidelines (harsh or abusive language).",
      };
    }
  }

  // Check cached moderation verdict for repeated phrases (0 AI tokens)
  const cache = getModCache();
  const cached = cache.get(spaced);
  if (cached) {
    return cached;
  }

  // Fast-path benign short ASCII banter/cheers without calling Gemini (saves tokens)
  const words = spaced.split(/\s+/).filter(Boolean);
  if (
    OBVIOUSLY_SAFE_PATTERN.test(trimmed) &&
    words.length <= 12 &&
    !/\b(die|kill|hate|ugly|cheat|rigged|suck|hell|damn|crap|fraud)\b/i.test(
      spaced
    )
  ) {
    return { allowed: true };
  }

  const ai = getGeminiClient();
  if (!ai || !tryAcquireGeminiSlot("interactive")) {
    return { allowed: true };
  }

  try {
    const response = await withGeminiTimeout(8_000, (abortSignal) =>
      ai.models.generateContent({
        model: getGeminiModel(),
        contents: `Moderate cricket fan chat for harsh words, abuse, hate, slurs, harassment, or spam. Allow normal cheering/banter. Return JSON {"allowed":boolean,"reason":string}. Msg:${JSON.stringify(trimmed)}`,
        config: {
          responseMimeType: "application/json",
          temperature: 0,
          maxOutputTokens: 40,
          abortSignal,
        },
      })
    );

    const parsed = parseGeminiJson<{ allowed?: boolean; reason?: string }>(
      response.text
    );
    if (!parsed) return { allowed: true };

    const result: ModerationResult =
      parsed.allowed === false
        ? {
            allowed: false,
            reason: parsed.reason || "Message flagged by AI moderation.",
          }
        : { allowed: true };

    if (cache.size >= 300) {
      const oldest = cache.keys().next().value;
      if (oldest !== undefined) cache.delete(oldest);
    }
    cache.set(spaced, result);
    return result;
  } catch (err) {
    handleGeminiError("Moderation", err);
    return { allowed: true };
  }
}
