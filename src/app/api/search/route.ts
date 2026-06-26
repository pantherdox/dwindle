import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { globalSearch } from "@/server/search/global";

// Phase 10.3 — Topbar live-suggest. Hit on every debounced keystroke; needs
// to be cheap, dynamic, and authed. Per-keystroke caching is off because the
// underlying corpus changes minute-to-minute and the query is short anyway.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const q = (req.nextUrl.searchParams.get("q") ?? "").trim().slice(0, 100);
  const perGroup = Number(req.nextUrl.searchParams.get("per") ?? "5");
  if (!q) {
    return NextResponse.json({
      q: "",
      total: 0,
      groups: { startup: [], person: [], post: [], thread: [], news: [] },
      suggestions: [],
      tookMs: 0,
    });
  }
  await connectDB();
  const result = await globalSearch({
    q,
    role: session.user.role,
    perGroup: Math.min(10, Math.max(1, perGroup)),
  });
  return NextResponse.json(result);
}
