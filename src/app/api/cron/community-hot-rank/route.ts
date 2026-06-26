import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { recomputeHotRanks } from "@/server/actions/threads";
import { MODERATION_CRON_SECRET } from "@/lib/verification/config";

// 9.2 — recompute Thread.hotRank every 5 minutes so the "Hot" sort doesn't
// have to compute it from scratch on every request. Authenticated identically
// to the moderation rescan: Vercel cron header or shared bearer secret.
export const runtime = "nodejs";

export async function GET(req: Request) {
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";
  if (MODERATION_CRON_SECRET) {
    if (!isVercelCron && provided !== MODERATION_CRON_SECRET) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
  }
  await connectDB();
  const result = await recomputeHotRanks(500);
  return NextResponse.json(result);
}
