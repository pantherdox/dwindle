import { Availability } from "@/models/Service";
import { connectDB } from "@/lib/db";

// Phase 6.2 — Google Calendar integration. The professional connects their
// primary calendar via OAuth; `getCalendarBusy` then returns busy ranges that
// `getBookableSlots` subtracts from the 14-day public view.

export const GOOGLE_SCOPES = "https://www.googleapis.com/auth/calendar.readonly";

export type GoogleTokens = {
  access_token: string;
  refresh_token?: string;
  expires_in?: number;
  token_type?: string;
};

export function googleOAuthConfigured() {
  return !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

export function buildAuthUrl(state: string, redirectUri: string) {
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID ?? "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: GOOGLE_SCOPES,
    access_type: "offline",
    prompt: "consent",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

export async function exchangeCode(code: string, redirectUri: string): Promise<GoogleTokens> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!res.ok) throw new Error(`google-token-exchange-${res.status}`);
  return res.json();
}

async function refreshAccessToken(refreshToken: string): Promise<string | null> {
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID ?? "",
      client_secret: process.env.GOOGLE_CLIENT_SECRET ?? "",
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as { access_token?: string };
  return json.access_token ?? null;
}

// Returns busy time ranges over the next 14 days for the professional's
// primary calendar. Returns [] if the user isn't connected or any step fails;
// the slot computation falls back to availability rules only.
export async function getCalendarBusy(
  professionalId: string
): Promise<{ start: number; end: number }[]> {
  await connectDB();
  const av = await Availability.findOne({ professional: professionalId }).lean<{
    googleCalendarConnected?: boolean;
    googleAccessToken?: string;
    googleRefreshToken?: string;
    googleCalendarId?: string;
  }>();
  if (!av?.googleCalendarConnected || !av.googleAccessToken) return [];

  const timeMin = new Date().toISOString();
  const timeMax = new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString();

  async function fetchBusy(accessToken: string) {
    const res = await fetch("https://www.googleapis.com/calendar/v3/freeBusy", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        timeMin,
        timeMax,
        items: [{ id: av?.googleCalendarId || "primary" }],
      }),
    });
    return res;
  }

  let res = await fetchBusy(av.googleAccessToken);
  if (res.status === 401 && av.googleRefreshToken) {
    const fresh = await refreshAccessToken(av.googleRefreshToken);
    if (fresh) {
      await Availability.updateOne(
        { professional: professionalId },
        { $set: { googleAccessToken: fresh } }
      );
      res = await fetchBusy(fresh);
    }
  }
  if (!res.ok) return [];
  const json = (await res.json()) as {
    calendars?: Record<string, { busy?: { start: string; end: string }[] }>;
  };
  const calId = av.googleCalendarId || "primary";
  const busy = json.calendars?.[calId]?.busy ?? [];
  return busy.map((b) => ({
    start: new Date(b.start).getTime(),
    end: new Date(b.end).getTime(),
  }));
}
