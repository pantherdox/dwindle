import { NextResponse } from "next/server";
import { runPromotionExpire } from "@/server/marketplace/promotion-expire";

// Phase 7.5 — runs every 30 min. Same auth pattern as the other marketplace
// crons: shared secret OR Vercel cron header.
export const runtime = "nodejs";

const SECRET = process.env.MARKETPLACE_CRON_SECRET;

export async function GET(req: Request) {
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";
  if (SECRET && !isVercelCron && provided !== SECRET) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const result = await runPromotionExpire();
  return NextResponse.json(result);
}
