import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { moderateChatText } from "@/lib/ai/moderate";
import { requireAuth } from "@/lib/auth";
import { checkChatRateLimit } from "@/lib/chat/rate-limit";
import { getRepository } from "@/lib/db";
import { getWsHub } from "@/lib/ws/hub";

const chatSchema = z.object({
  text: z.string().trim().min(1).max(500),
});

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }
    const messages = await repo.getRecentChatMessages(id, 50);
    return NextResponse.json({ messages }, { status: 200 });
  } catch (err) {
    console.error("GET /api/matches/[id]/chat error:", err);
    return NextResponse.json(
      { error: "Failed to load chat" },
      { status: 500 }
    );
  }
}

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requireAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  try {
    const { id } = await context.params;
    const repo = getRepository();
    const match = await repo.getMatchById(id);
    if (!match) {
      return NextResponse.json({ error: "Match not found" }, { status: 404 });
    }

    const body = await req.json().catch(() => null);
    const parsed = chatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Chat message text is required (1-500 chars)" },
        { status: 400 }
      );
    }

    const rateKey = `${id}:${auth.user.id}`;
    const preRate = await checkChatRateLimit(rateKey, false);
    if (!preRate.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded: max 5 messages per 10 seconds" },
        {
          status: 429,
          headers: { "Retry-After": String(preRate.retryAfterSeconds) },
        }
      );
    }

    const moderation = await moderateChatText(parsed.data.text);
    if (!moderation.allowed) {
      return NextResponse.json(
        {
          error: moderation.reason || "Message blocked by moderation",
        },
        { status: 422 }
      );
    }

    const rate = await checkChatRateLimit(rateKey, true);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: "Rate limit exceeded: max 5 messages per 10 seconds" },
        {
          status: 429,
          headers: { "Retry-After": String(rate.retryAfterSeconds) },
        }
      );
    }

    const message = await repo.createChatMessage({
      id: crypto.randomUUID(),
      matchId: id,
      userId: auth.user.id,
      userName: auth.user.name,
      text: parsed.data.text,
    });

    await getWsHub().publishEvent(id, {
      type: "chat",
      matchId: id,
      message,
    });

    return NextResponse.json({ message }, { status: 201 });
  } catch (err) {
    console.error("POST /api/matches/[id]/chat error:", err);
    return NextResponse.json(
      { error: "Failed to post chat message" },
      { status: 500 }
    );
  }
}
