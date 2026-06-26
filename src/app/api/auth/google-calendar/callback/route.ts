import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Availability } from "@/models/Service";
import { exchangeCode, googleOAuthConfigured } from "@/server/marketplace/google-calendar";

export const runtime = "nodejs";

// Phase 6.2 — OAuth redirect target. Validates state, exchanges the code for
// tokens, stores them on the professional's Availability row.
export async function GET(req: Request) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.redirect(new URL("/login", req.url));
  if (!googleOAuthConfigured()) {
    return NextResponse.redirect(new URL("/services/manage?gcal=unavailable", req.url));
  }
  const url = new URL(req.url);
  const state = url.searchParams.get("state");
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const cookieStore = await cookies();
  const expected = cookieStore.get("gcal_oauth_state")?.value;
  cookieStore.delete("gcal_oauth_state");
  if (error) {
    return NextResponse.redirect(new URL(`/services/manage?gcal=${encodeURIComponent(error)}`, req.url));
  }
  if (!state || state !== expected || !code) {
    return NextResponse.redirect(new URL("/services/manage?gcal=bad-state", req.url));
  }
  const redirectUri = new URL("/api/auth/google-calendar/callback", req.url).toString();
  try {
    const tokens = await exchangeCode(code, redirectUri);
    await connectDB();
    await Availability.updateOne(
      { professional: session.user.id },
      {
        $set: {
          professional: session.user.id,
          googleCalendarConnected: true,
          googleAccessToken: tokens.access_token,
          googleRefreshToken: tokens.refresh_token,
          googleCalendarId: "primary",
        },
      },
      { upsert: true }
    );
    return NextResponse.redirect(new URL("/services/manage?gcal=connected", req.url));
  } catch (e) {
    console.error("[gcal] callback failed", e);
    return NextResponse.redirect(new URL("/services/manage?gcal=failed", req.url));
  }
}
