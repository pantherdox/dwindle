import { NextResponse, type NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { authorizeCron } from "@/lib/news/cron-auth";
import { recomputeWeeklyLeaderboard } from "@/server/news/leaderboard";

// Phase 8.3 — Monday 00:00 UTC pre-compute. /news pulls from
// WeeklyLeaderboard, so this keeps the home rail snappy.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  await connectDB();
  const result = await recomputeWeeklyLeaderboard();
  return NextResponse.json(result);
}
