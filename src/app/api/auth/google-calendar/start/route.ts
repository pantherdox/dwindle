import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import crypto from "node:crypto";
import { auth } from "@/lib/auth";
import { buildAuthUrl, googleOAuthConfigured } from "@/server/marketplace/google-calendar";

export const runtime = "nodejs";

// Phase 6.2 — kick off the Google Calendar OAuth flow. Stores a CSRF state
// cookie so the callback can confirm the redirect came from us.
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.redirect(new URL("/login", req.url));
  if (!googleOAuthConfigured()) {
    return NextResponse.json({ error: "GOOGLE_OAUTH_NOT_CONFIGURED" }, { status: 503 });
  }
  if (session.user.role !== "lawyer" && session.user.role !== "ca") {
    return NextResponse.json({ error: "NOT_A_PROFESSIONAL" }, { status: 403 });
  }
  // Phase 7.3 — calendar sync is gated on Consultant Pro. Free pros get
  // bounced to the pricing page with the feature key so the UI highlights
  // the right plan.
  const { userPlan } = await import("@/lib/payments/gating");
  const { planAllows } = await import("@/lib/payments/plans");
  const plan = await userPlan(session.user.id);
  if (!planAllows(plan, "calendar.sync")) {
    return NextResponse.redirect(new URL("/pricing?from=calendar.sync", req.url));
  }
  const state = crypto.randomBytes(16).toString("hex");
  const cookieStore = await cookies();
  cookieStore.set("gcal_oauth_state", state, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/google-calendar",
    maxAge: 600,
  });
  const redirectUri = new URL("/api/auth/google-calendar/callback", req.url).toString();
  return NextResponse.redirect(buildAuthUrl(state, redirectUri));
}
