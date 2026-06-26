import { NextResponse, type NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { authorizeCron } from "@/lib/news/cron-auth";
import { sendWeeklyDigest } from "@/server/newsletter/digest";

// Phase 8.5 — fires Monday 09:00 IST (= 03:30 UTC). The vercel.json schedule
// is set in UTC so we use 30 3 * * 1.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function GET(req: NextRequest) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  await connectDB();
  const dryRun = new URL(req.url).searchParams.get("dryRun") === "1";
  const result = await sendWeeklyDigest({ dryRun });
  return NextResponse.json(result);
}
