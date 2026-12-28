import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { getAuthUserFromRequest } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import { getVapidKeys } from "@/lib/push";
import {
  checkSlidingWindowRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

function isAllowedPushEndpoint(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol === "https:") return true;
    if (
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1")
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

const endpointSchema = z
  .string()
  .url()
  .max(1000)
  .refine(isAllowedPushEndpoint, "HTTPS push endpoint required");

const subscribeSchema = z.object({
  endpoint: endpointSchema,
  keys: z.object({
    p256dh: z.string().min(1).max(255),
    auth: z.string().min(1).max(255),
  }),
});

const unsubscribeSchema = z.object({
  endpoint: endpointSchema,
});

export async function GET() {
  const { publicKey } = getVapidKeys();
  return NextResponse.json({ publicKey }, { status: 200 });
}

export async function POST(req: Request) {
  const rate = checkSlidingWindowRateLimit(
    `push:sub:${getClientIp(req)}`,
    15,
    60_000
  );
  if (!rate.allowed) {
    return rateLimitResponse(
      "Too many push subscription requests.",
      rate.retryAfterSeconds
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = subscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid push subscription payload" },
        { status: 400 }
      );
    }

    const user = await getAuthUserFromRequest(req);
    await getRepository().savePushSubscription({
      id: crypto.randomUUID(),
      userId: user?.id ?? null,
      endpoint: parsed.data.endpoint,
      p256dh: parsed.data.keys.p256dh,
      auth: parsed.data.keys.auth,
    });

    return NextResponse.json({ subscribed: true }, { status: 201 });
  } catch (err) {
    console.error("POST /api/push/subscribe error:", err);
    return NextResponse.json(
      { error: "Failed to store push subscription" },
      { status: 500 }
    );
  }
}

export async function DELETE(req: Request) {
  const rate = checkSlidingWindowRateLimit(
    `push:unsub:${getClientIp(req)}`,
    15,
    60_000
  );
  if (!rate.allowed) {
    return rateLimitResponse(
      "Too many unsubscribe requests.",
      rate.retryAfterSeconds
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = unsubscribeSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Valid endpoint required" },
        { status: 400 }
      );
    }
    await getRepository().deletePushSubscription(parsed.data.endpoint);
    return NextResponse.json({ unsubscribed: true }, { status: 200 });
  } catch {
    return NextResponse.json(
      { error: "Failed to unsubscribe" },
      { status: 500 }
    );
  }
}
