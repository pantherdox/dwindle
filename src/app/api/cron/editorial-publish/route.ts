import { NextResponse, type NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { EditorialPiece } from "@/models/News";
import { authorizeCron } from "@/lib/news/cron-auth";

// Phase 8.4 — promote scheduled editorial pieces whose `publishAt` has
// passed. Runs hourly. We use updateMany so a backlog (say, after an outage)
// publishes in one shot.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  await connectDB();
  const now = new Date();
  const res = await EditorialPiece.updateMany(
    { status: "scheduled", publishAt: { $lte: now } },
    { $set: { status: "published", publishedAt: now } }
  );
  return NextResponse.json({ promoted: res.modifiedCount ?? 0 });
}
