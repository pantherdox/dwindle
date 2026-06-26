import { NextResponse } from "next/server";
import { runBookingAutoCancel } from "@/server/marketplace/auto-cancel";

// Phase 6.3 — auto-cancel `requested` bookings past their 48h accept window.
// Auth: shared secret OR Vercel cron header. Same shape as moderation-rescan.
export const runtime = "nodejs";

const SECRET = process.env.MARKETPLACE_CRON_SECRET;

export async function GET(req: Request) {
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";
  if (SECRET && !isVercelCron && provided !== SECRET) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const result = await runBookingAutoCancel();
  return NextResponse.json(result);
}
