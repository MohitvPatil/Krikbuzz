import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { getRepository, getRepositoryMode } from "@/lib/db";
import { queryRows } from "@/lib/db/oracle";

export const dynamic = "force-dynamic";

function timingSafeBearerMatch(header: string | null, secret: string): boolean {
  if (!header) return false;
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(header, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    if (!timingSafeBearerMatch(req.headers.get("authorization"), cronSecret)) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  try {
    const mode = getRepositoryMode();
    if (mode === "oracle") {
      await queryRows<{ OK: number }>(`SELECT 1 AS OK FROM DUAL`);
    } else {
      await getRepository().ensureInitialized();
    }

    return NextResponse.json(
      {
        ok: true,
        mode,
        timestamp: new Date().toISOString(),
      },
      { status: 200 }
    );
  } catch (err) {
    console.error("GET /api/cron/keepalive error:", err);
    return NextResponse.json(
      { ok: false, error: "Database keepalive failed" },
      { status: 500 }
    );
  }
}
