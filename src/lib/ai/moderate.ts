import { getGeminiClient, getGeminiModel } from "./gemini";

export interface ModerationResult {
  allowed: boolean;
  reason?: string;
}

// Fast deterministic safety net for overt abuse, slurs, threats, or spam
const BLOCKED_PATTERNS: RegExp[] = [
  /\b(f+u+c+k+(?:ing|er|ed|s)?|sh+i+t+(?:ty|s|head)?|b+i+t+c+h+(?:es|ing)?|a+s+s+h+o+l+e+s?|c+u+n+t+s?|m+o+t+h+e+r+f+u+c+k+e*r*s?|b+a+s+t+a+r+d+s?|d+i+c+k+h+e+a+d+s?)\b/i,
  /\b(k+i+l+l+\s+y+o+u+r+s+e+l+f+|k+y+s+|r+a+p+e+)\b/i,
  /\b(idiot|moron|loser|scum|trash)(?:s|ic)?\b/i,
  /\b(n+i+g+g+a+s?|n+i+g+g+e+r+s?|f+a+g+g+o+t+s?|r+e+t+a+r+d+s?)\b/i,
  /(kill\s+them|bomb\s+the\s+stadium|shoot\s+the)/i,
];

export async function moderateChatText(text: string): Promise<ModerationResult> {
  const trimmed = text.trim();
  if (!trimmed) {
    return { allowed: false, reason: "Message cannot be empty." };
  }

  for (const pattern of BLOCKED_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        allowed: false,
        reason: "Message violates community guidelines (abusive language).",
      };
    }
  }

  const ai = getGeminiClient();
  if (!ai) {
    return { allowed: true };
  }

  try {
    const response = await ai.models.generateContent({
      model: getGeminiModel(),
      contents: `Classify whether the following live cricket fan chat message contains abuse, hate speech, harassment, profanity, slurs, threats, or spam.
Reply strictly with JSON: {"allowed": true|false, "reason": "short reason if blocked"}.
Allow normal cricket banter, cheering, emojis, and mild frustration about a match (e.g., "bad shot!", "what a drop!").
Message: ${JSON.stringify(trimmed)}`,
      config: {
        responseMimeType: "application/json",
        temperature: 0,
      },
    });

    const raw = response.text?.trim();
    if (!raw) return { allowed: true };

    const parsed = JSON.parse(raw) as { allowed?: boolean; reason?: string };
    if (parsed.allowed === false) {
      return {
        allowed: false,
        reason: parsed.reason || "Message flagged by AI moderation.",
      };
    }
    return { allowed: true };
  } catch (err) {
    console.warn("[Moderation] Gemini error, using deterministic result:", err);
    return { allowed: true };
  }
}
