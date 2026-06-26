import { NextResponse } from "next/server";
import { runSubscriptionDunning } from "@/server/marketplace/subscription-dunning";

// Phase 7.9 — safety-net dunning sweep. Same auth shape as the other crons.
export const runtime = "nodejs";

const SECRET = process.env.MARKETPLACE_CRON_SECRET;

export async function GET(req: Request) {
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";
  if (SECRET && !isVercelCron && provided !== SECRET) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const result = await runSubscriptionDunning();
  return NextResponse.json(result);
}
