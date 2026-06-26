import { NextResponse, type NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { authorizeCron } from "@/lib/news/cron-auth";
import { runDealAlerts } from "@/server/search/deal-alerts";

// Phase 10.4 — scheduled every 5 minutes (vercel.json). For every Investor-Pro
// saved search with alerts enabled, push a bell + email when new startups
// match. Watermark bumps on each run so the same startup never alerts twice.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  await connectDB();
  const summary = await runDealAlerts();
  return NextResponse.json(summary);
}
