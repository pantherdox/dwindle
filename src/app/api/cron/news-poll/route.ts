import { NextResponse, type NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { authorizeCron } from "@/lib/news/cron-auth";
import { pollAllSources, seedDefaultSources } from "@/server/news/ingest";

// Phase 8.1 — RSS poller. Runs every 30 minutes (vercel.json). Seeds the
// default source list on first run so a fresh deploy has something to poll.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: NextRequest) {
  if (!authorizeCron(req)) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  await connectDB();
  const seeded = await seedDefaultSources();
  const results = await pollAllSources({ ogScrape: true });
  const totals = results.reduce(
    (acc, r) => ({
      fetched: acc.fetched + r.fetched,
      inserted: acc.inserted + r.inserted,
      skipped: acc.skipped + r.skipped,
    }),
    { fetched: 0, inserted: 0, skipped: 0 }
  );
  return NextResponse.json({ seeded, totals, results });
}
