import { NextResponse, type NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { authorizeCron } from "@/lib/news/cron-auth";
import { scrapeFundingRounds } from "@/server/news/funding";

// Phase 8.2 — daily funding ticker scrape. Marquee on /news pulls from
// FundingTicker collection; admins can also enter rounds manually.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  await connectDB();
  const result = await scrapeFundingRounds();
  return NextResponse.json(result);
}
