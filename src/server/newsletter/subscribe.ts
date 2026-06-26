import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { Resend } from "resend";
import { NewsletterSubscription } from "@/models/News";

// Phase 8.5 — Resend Audiences integration.
//
// We keep our own NewsletterSubscription doc as the source of truth
// (frequency, sectors, unsubscribe token) and mirror contacts into a Resend
// Audience so we can use Resend's batch send + suppression handling on send
// day. The audience id is read from `RESEND_AUDIENCE_ID`; without it we
// degrade gracefully — local copy stays correct, just no Resend mirroring.

let resendClient: Resend | null | undefined;
function getResend(): Resend | null {
  if (resendClient !== undefined) return resendClient;
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    resendClient = null;
    return null;
  }
  resendClient = new Resend(key);
  return resendClient;
}

function audienceId(): string | null {
  return process.env.RESEND_AUDIENCE_ID || null;
}

function signedToken(email: string): string {
  const salt = process.env.NEXTAUTH_SECRET ?? "dev-secret";
  const nonce = randomBytes(8).toString("hex");
  const sig = createHash("sha256").update(`${email}:${nonce}:${salt}`).digest("hex").slice(0, 24);
  return `${nonce}.${sig}`;
}

export function verifyUnsubscribeToken(email: string, token: string): boolean {
  const [nonce, sig] = (token ?? "").split(".");
  if (!nonce || !sig) return false;
  const salt = process.env.NEXTAUTH_SECRET ?? "dev-secret";
  const want = createHash("sha256").update(`${email}:${nonce}:${salt}`).digest("hex").slice(0, 24);
  // Length-equal compare without timingSafeEqual to avoid a Buffer import here.
  if (sig.length !== want.length) return false;
  let acc = 0;
  for (let i = 0; i < sig.length; i++) acc |= sig.charCodeAt(i) ^ want.charCodeAt(i);
  return acc === 0;
}

export async function ensureNewsletterSubscription(opts: {
  userId?: string;
  email: string;
  name?: string;
  sectors?: string[];
  geos?: string[];
}) {
  const email = opts.email.toLowerCase();
  const existing = await NewsletterSubscription.findOne({ email });
  if (existing) {
    existing.frequency = "weekly";
    existing.unsubscribedAt = undefined;
    if (opts.userId) existing.user = opts.userId as unknown as never;
    if (opts.name) existing.name = opts.name;
    if (opts.sectors) existing.sectors = opts.sectors;
    if (opts.geos) existing.geos = opts.geos;
    await existing.save();
    await mirrorToAudience(email, opts.name);
    return existing;
  }
  const sub = await NewsletterSubscription.create({
    user: opts.userId,
    email,
    name: opts.name,
    sectors: opts.sectors ?? [],
    geos: opts.geos ?? [],
    frequency: "weekly",
    unsubscribeToken: signedToken(email),
  });
  await mirrorToAudience(email, opts.name);
  return sub;
}

export async function removeNewsletterSubscription(opts: { email: string }) {
  const email = opts.email.toLowerCase();
  await NewsletterSubscription.updateOne(
    { email },
    { $set: { frequency: "off", unsubscribedAt: new Date() } }
  );
  const r = getResend();
  const aid = audienceId();
  if (r && aid) {
    try {
      await r.contacts.update({ audienceId: aid, email, unsubscribed: true });
    } catch {
      // Resend mirror is best-effort; local state is authoritative.
    }
  }
}

async function mirrorToAudience(email: string, name?: string) {
  const r = getResend();
  const aid = audienceId();
  if (!r || !aid) return;
  try {
    const res = await r.contacts.create({
      audienceId: aid,
      email,
      firstName: name?.split(" ")[0],
      unsubscribed: false,
    });
    const id =
      typeof res === "object" && res !== null && "data" in res
        ? (res as { data?: { id?: string } }).data?.id
        : undefined;
    if (id) {
      await NewsletterSubscription.updateOne({ email }, { $set: { resendContactId: id } });
    }
  } catch {
    // Already-exists is fine; we leave a single source of truth locally.
  }
}
