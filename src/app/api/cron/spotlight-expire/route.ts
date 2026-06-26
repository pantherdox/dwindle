import { NextResponse, type NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { Spotlight } from "@/models/News";
import { authorizeCron } from "@/lib/news/cron-auth";

// Phase 8.7 — daily cleanup of expired spotlights. The `endsAt` index keeps
// the query cheap.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  await connectDB();
  const now = new Date();
  const res = await Spotlight.deleteMany({ endsAt: { $lt: now } });
  return NextResponse.json({ removed: res.deletedCount ?? 0 });
}
