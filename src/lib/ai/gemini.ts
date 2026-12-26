import { GoogleGenAI } from "@google/genai";
import { loadEnvFiles } from "@/lib/env";

loadEnvFiles();

const globalForGemini = globalThis as unknown as {
  __krikbuzzGemini?: GoogleGenAI;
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
