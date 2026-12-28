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

const loginSchema = z.object({
  email: z.string().trim().email().max(255),
  password: z.string().min(1).max(128),
});

export async function POST(req: Request) {
  const rate = checkSlidingWindowRateLimit(
    `auth:login:${getClientIp(req)}`,
    15,
    60_000
  );
  if (!rate.allowed) {
    return rateLimitResponse(
      "Too many login attempts. Please wait and try again.",
      rate.retryAfterSeconds
    );
  }

  try {
    const body = await req.json().catch(() => null);
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Email and password are required" },
        { status: 400 }
      );
    }

    const repo = getRepository();
    await repo.ensureInitialized();

    const stored = await repo.findUserByEmail(parsed.data.email);
    if (!stored) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    const valid = await bcrypt.compare(
      parsed.data.password,
      stored.passwordHash
    );
    if (!valid) {
      return NextResponse.json(
        { error: "Invalid email or password" },
        { status: 401 }
      );
    }

    const user = {
      id: stored.id,
      email: stored.email,
      name: stored.name,
      role: stored.role,
      createdAt: stored.createdAt,
    };

    const token = await signAuthToken({
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
    });

    return NextResponse.json({ token, user }, { status: 200 });
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
