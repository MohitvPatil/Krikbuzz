import { SignJWT, jwtVerify } from "jose";
import { NextResponse } from "next/server";
import type { AuthUser, UserRole } from "@/lib/cricket/types";

const globalForAuth = globalThis as unknown as {
  __krikbuzzJwtSecret?: Uint8Array;
};

function getJwtSecret(): Uint8Array {
  if (!globalForAuth.__krikbuzzJwtSecret) {
    const raw =
      process.env.JWT_SECRET || "krikbuzz-dev-secret-change-in-production";
    globalForAuth.__krikbuzzJwtSecret = new TextEncoder().encode(raw);
  }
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
    const { payload } = await jwtVerify(token, getJwtSecret());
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
