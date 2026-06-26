import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { FundingTicker } from "@/models/News";

// Phase 8.2 — ticker auto-refresh (acceptance: every 60s on the client).
// Authenticated so a scraper can't poll the live list.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  await connectDB();
  const rows = await FundingTicker.find()
    .sort({ publishedAt: -1 })
    .limit(10)
    .lean<{ company?: string; amount?: string; round?: string }[]>();
  return NextResponse.json({
    items: rows.map(
      (r) => `${r.company ?? ""} ${r.round ? `(${r.round})` : ""} ${r.amount ?? ""}`.trim()
    ),
  });
}
