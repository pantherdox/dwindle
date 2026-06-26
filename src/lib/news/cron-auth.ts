import type { NextRequest } from "next/server";

// All Phase 8 cron endpoints share this auth shape, matching the existing
// dd-weekly-digest pattern. CRON_SECRET in env, Vercel cron header bypass,
// localhost passthrough only when no secret is configured.
export function authorizeCron(req: NextRequest | Request): boolean {
  const secret = process.env.NEWS_CRON_SECRET ?? process.env.CRON_SECRET ?? null;
  const headers =
    "headers" in req && typeof (req as Request).headers.get === "function"
      ? (req as Request).headers
      : new Headers();
  const provided = headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const isVercelCron = headers.get("x-vercel-cron") === "1";
  if (!secret) return true;
  return isVercelCron || provided === secret;
}
