import { NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { getRepository } from "@/lib/db";

export async function GET(req: Request) {
  const auth = await requireAuth(req);
  if (auth.errorResponse) return auth.errorResponse;

  const repo = getRepository();
  await repo.ensureInitialized();
  const user = await repo.findUserById(auth.user.id);
  if (!user) {
    return NextResponse.json(
      { error: "Unauthorized: account no longer exists" },
      { status: 401 }
    );
  }

  return NextResponse.json({ user }, { status: 200 });
}
