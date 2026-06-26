import { NextResponse, type NextRequest } from "next/server";
import { connectDB } from "@/lib/db";
import { verifyUnsubscribeToken, removeNewsletterSubscription } from "@/server/newsletter/subscribe";

// Phase 8.5 — one-click unsubscribe (compliance acceptance criterion).
// The email's footer link points here with a signed token; we honour the
// unsubscribe immediately without requiring login.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const email = (url.searchParams.get("email") ?? "").toLowerCase();
  const token = url.searchParams.get("t") ?? "";
  if (!email || !token || !verifyUnsubscribeToken(email, token)) {
    return NextResponse.json({ error: "INVALID_TOKEN" }, { status: 400 });
  }
  await connectDB();
  await removeNewsletterSubscription({ email });
  return new NextResponse(
    `<!doctype html><html><body style="font-family:Inter,sans-serif;max-width:480px;margin:80px auto;padding:0 24px;color:#333;">
      <h2 style="margin:0 0 8px;">You're unsubscribed</h2>
      <p style="color:#666;">We won't email you the weekly digest again. You can re-subscribe any time from <a href="/settings/notifications">notification settings</a>.</p>
    </body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } }
  );
}

// RFC 8058 one-click POST. Same logic.
export async function POST(req: NextRequest) {
  return GET(req);
}
