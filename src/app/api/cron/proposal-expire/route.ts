import { NextResponse } from "next/server";
import { runProposalExpire } from "@/server/marketplace/proposal-expire";

// Phase 6.4 — flip stale `open` briefs to `expired`. Auth shape mirrors the
// other marketplace cron: shared secret or Vercel cron header.
export const runtime = "nodejs";

const SECRET = process.env.MARKETPLACE_CRON_SECRET;

export async function GET(req: Request) {
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";
  if (SECRET && !isVercelCron && provided !== SECRET) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const result = await runProposalExpire();
  return NextResponse.json(result);
}
