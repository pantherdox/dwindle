import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { notifyUpcomingAmas } from "@/server/actions/threads";
import { MODERATION_CRON_SECRET } from "@/lib/verification/config";

// 9.9 — runs every 5 minutes; sends each AMA host a "going live in 1 hour"
// digest. The action is idempotent on a single timestamp; if the cron fires
// twice the host gets two pings (rare, acceptable).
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
  const result = await notifyUpcomingAmas();
  return NextResponse.json(result);
}
