import crypto from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import type { AuthUser, UserRole } from "@/lib/cricket/types";
import { loadEnvFiles } from "@/lib/env";

loadEnvFiles();

const INSECURE_PLACEHOLDER_SECRETS = new Set([
  "krikbuzz-dev-secret-change-in-production",
  "change-this-to-a-long-random-secret-in-production",
]);

const globalForAuth = globalThis as unknown as {
  __krikbuzzJwtSecret?: Uint8Array;
};

function getJwtSecret(): Uint8Array {
  if (globalForAuth.__krikbuzzJwtSecret) {
    return globalForAuth.__krikbuzzJwtSecret;
  }

  const configured = process.env.JWT_SECRET?.trim();
  const isProd = process.env.NODE_ENV === "production";

  if (configured) {
    if (
      isProd &&
      (INSECURE_PLACEHOLDER_SECRETS.has(configured) || configured.length < 32)
    ) {
      throw new Error(
        "JWT_SECRET must be at least 32 characters and not a default placeholder in production."
      );
    }
    globalForAuth.__krikbuzzJwtSecret = new TextEncoder().encode(configured);
    return globalForAuth.__krikbuzzJwtSecret;
  }

  if (isProd) {
    throw new Error("JWT_SECRET environment variable is required in production.");
  }

  // Generate an ephemeral per-process CSPRNG secret for local dev/test when unset
  const ephemeral = crypto.randomBytes(32).toString("hex");
  globalForAuth.__krikbuzzJwtSecret = new TextEncoder().encode(ephemeral);
  return globalForAuth.__krikbuzzJwtSecret;
}

export async function signAuthToken(user: AuthUser): Promise<string> {
  return new SignJWT({
    email: user.email,
    name: user.name,
    role: user.role,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getJwtSecret());
}

export async function verifyAuthToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret(), {
      algorithms: ["HS256"],
    });
    if (!payload.sub || typeof payload.email !== "string") return null;
    const role: UserRole = payload.role === "admin" ? "admin" : "fan";
    return {
      id: payload.sub,
      email: payload.email,
      name: typeof payload.name === "string" ? payload.name : "Fan",
      role,
    };
  } catch {
    return null;
  }
}

export async function getAuthUserFromRequest(
  req: Request
): Promise<AuthUser | null> {
  const header = req.headers.get("authorization") || "";
  if (!header.toLowerCase().startsWith("bearer ")) return null;
  const token = header.slice(7).trim();
  if (!token) return null;
  return verifyAuthToken(token);
}

export async function requireAuth(
  req: Request,
  options?: { role?: UserRole }
): Promise<
  | { user: AuthUser; errorResponse?: undefined }
  | { user?: undefined; errorResponse: NextResponse }
> {
  const user = await getAuthUserFromRequest(req);
  if (!user) {
    return {
      errorResponse: NextResponse.json(
        { error: "Unauthorized: Bearer token required" },
        { status: 401 }
      ),
    };
  }
  if (options?.role && user.role !== options.role) {
    return {
      errorResponse: NextResponse.json(
        { error: "Forbidden: insufficient role" },
        { status: 403 }
      ),
    };
  }
  return { user };
}
