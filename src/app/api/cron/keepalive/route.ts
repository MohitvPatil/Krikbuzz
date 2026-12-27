import { NextResponse } from "next/server";
import { getRepository, getRepositoryMode } from "@/lib/db";
import { queryRows } from "@/lib/db/oracle";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET?.trim();
  if (cronSecret) {
    const authHeader = req.headers.get("authorization");
    if (authHeader !== `Bearer ${cronSecret}`) {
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
