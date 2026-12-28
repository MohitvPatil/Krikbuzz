import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { NextResponse } from "next/server";
import { z } from "zod";
import { signAuthToken } from "@/lib/auth";
import { getRepository } from "@/lib/db";
import {
  checkSlidingWindowRateLimit,
  getClientIp,
  rateLimitResponse,
} from "@/lib/rate-limit";

const signupSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(6).max(128),
  name: z.string().trim().min(1).max(120),
});

export async function POST(req: Request) {
  const rate = checkSlidingWindowRateLimit(
    `auth:signup:${getClientIp(req)}`,
    10,
    60_000
  );
  if (!rate.allowed) {
    return rateLimitResponse(
      "Too many signup attempts. Please wait and try again.",
      rate.retryAfterSeconds
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = signupSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid signup payload", details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const repo = getRepository();
    await repo.ensureInitialized();

    const passwordHash = await bcrypt.hash(parsed.data.password, 10);
    // Server always forces new signups to 'fan' role regardless of client input
    const user = await repo.createUser({
      id: crypto.randomUUID(),
      email: parsed.data.email.toLowerCase(),
      passwordHash,
      name: parsed.data.name,
      role: "fan",
    });

    const token = await signAuthToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    return NextResponse.json({ token, user }, { status: 201 });
  } catch (err: unknown) {
    const code = (err as { code?: string })?.code;
    if (code === "EMAIL_EXISTS") {
      return NextResponse.json(
        { error: "An account with this email already exists" },
        { status: 409 }
      );
    }
    console.error("Signup error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
