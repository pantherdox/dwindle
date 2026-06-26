// Phase 7.1 — Stripe driver.
//
// Direct REST integration (no `stripe` npm SDK). All endpoints documented at
// https://stripe.com/docs/api. We use only the form-encoded API surface, which
// is the documented contract; the SDK is just sugar over the same calls.
//
// Why no SDK: the SDK adds ~2MB to the install and tries to do things like
// retries and version pinning that we'd rather control. `fetch` is sufficient.
//
// Environment:
//   STRIPE_SECRET_KEY        — sk_test_... / sk_live_...
//   STRIPE_WEBHOOK_SECRET    — whsec_...
//   STRIPE_PRICE_<TIER>_<CCY>— e.g. STRIPE_PRICE_FOUNDER_PRO_USD=price_xxx
//   STRIPE_PLATFORM_FEE_BPS  — override default 10% if set
//   APP_URL                  — public origin used for success/cancel URLs

import crypto from "node:crypto";
import type { PlanTier } from "./types";

const STRIPE_API = "https://api.stripe.com/v1";

function key() {
  const k = process.env.STRIPE_SECRET_KEY;
  if (!k) throw new Error("STRIPE_SECRET_KEY missing");
  return k;
}

// Stripe accepts form-urlencoded bodies. Nested objects use bracket notation
// (`metadata[foo]=bar`); arrays append `[0]`, `[1]`. This helper flattens.
export function encode(obj: Record<string, unknown>, prefix = ""): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item && typeof item === "object") {
          parts.push(encode(item as Record<string, unknown>, `${key}[${i}]`));
        } else {
          parts.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
        }
      });
    } else if (typeof v === "object") {
      parts.push(encode(v as Record<string, unknown>, key));
    } else {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
    }
  }
  return parts.join("&");
}

async function stripeFetch<T = unknown>(
  path: string,
  init: { method?: string; body?: Record<string, unknown>; idempotencyKey?: string } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    Authorization: `Bearer ${key()}`,
    "Content-Type": "application/x-www-form-urlencoded",
  };
  if (init.idempotencyKey) headers["Idempotency-Key"] = init.idempotencyKey;
  const res = await fetch(`${STRIPE_API}${path}`, {
    method: init.method ?? "POST",
    headers,
    body: init.body ? encode(init.body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) {
    const msg = (json as { error?: { message?: string } })?.error?.message ?? `Stripe HTTP ${res.status}`;
    const err = new Error(msg) as Error & { providerCode?: string };
    err.providerCode = (json as { error?: { code?: string } })?.error?.code;
    throw err;
  }
  return json as T;
}

// === Customers ===
export async function createCustomer(args: { email: string; name: string; metadata?: Record<string, string> }) {
  const c = await stripeFetch<{ id: string }>("/customers", {
    body: { email: args.email, name: args.name, metadata: args.metadata ?? {} },
  });
  return c.id;
}

// === Checkout sessions (subscriptions) ===
//
// We use Checkout instead of building our own card form so we stay in PCI scope
// SAQ A (acceptance criterion 5). The hosted page collects card data; we never
// see a PAN.
export async function createSubscriptionCheckout(args: {
  customerId: string;
  priceId: string;
  successUrl: string;
  cancelUrl: string;
  trialDays?: number;
  couponCode?: string;
  promotionCodeId?: string;
  metadata?: Record<string, string>;
}) {
  const body: Record<string, unknown> = {
    mode: "subscription",
    customer: args.customerId,
    "line_items": [{ price: args.priceId, quantity: 1 }],
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    // 7.8 — Stripe Tax auto-computes VAT/sales tax for the customer's country.
    automatic_tax: { enabled: true },
    allow_promotion_codes: true,
    metadata: args.metadata ?? {},
  };
  const subscriptionData: Record<string, unknown> = {};
  if (args.trialDays && args.trialDays > 0) subscriptionData.trial_period_days = args.trialDays;
  if (args.metadata) subscriptionData.metadata = args.metadata;
  if (Object.keys(subscriptionData).length) body.subscription_data = subscriptionData;
  if (args.promotionCodeId) body.discounts = [{ promotion_code: args.promotionCodeId }];
  const s = await stripeFetch<{ id: string; url: string }>(`/checkout/sessions`, { body });
  return { sessionId: s.id, url: s.url };
}

// === Customer Portal ===
//
// Self-service plan changes, payment method updates, invoices. The portal
// session is short-lived; we mint one on demand from `/settings/billing`.
export async function createBillingPortalSession(args: { customerId: string; returnUrl: string }) {
  const s = await stripeFetch<{ id: string; url: string }>(`/billing_portal/sessions`, {
    body: { customer: args.customerId, return_url: args.returnUrl },
  });
  return s.url;
}

export async function cancelSubscription(subscriptionId: string, atPeriodEnd = true) {
  if (atPeriodEnd) {
    return stripeFetch(`/subscriptions/${subscriptionId}`, {
      body: { cancel_at_period_end: "true" },
    });
  }
  return stripeFetch(`/subscriptions/${subscriptionId}`, { method: "DELETE" });
}

// Reverse a `cancel_at_period_end=true`. Used by the resume flow when the
// user changes their mind inside the current billing period.
export async function resumeSubscription(subscriptionId: string) {
  return stripeFetch(`/subscriptions/${subscriptionId}`, {
    body: { cancel_at_period_end: "false" },
  });
}

// === Connect (marketplace) ===
export async function createExpressAccount(args: { email: string; country: string }) {
  const a = await stripeFetch<{ id: string }>("/accounts", {
    body: { type: "express", email: args.email, country: args.country },
  });
  return a.id;
}

export async function createOnboardingLink(args: { accountId: string; refreshUrl: string; returnUrl: string }) {
  const l = await stripeFetch<{ url: string }>("/account_links", {
    body: {
      account: args.accountId,
      refresh_url: args.refreshUrl,
      return_url: args.returnUrl,
      type: "account_onboarding",
    },
  });
  return l.url;
}

// 7.4 — booking checkout. Destination charge: funds land on the platform
// balance, fee is retained, the rest is transferred to the connected pro on
// completion. We do NOT use `transfer_data` directly because that releases
// funds immediately; we want platform-held escrow until the founder marks the
// booking complete.
export async function createBookingCheckout(args: {
  customerId: string;
  amount: number;
  currency: string;
  bookingId: string;
  professionalAccountId: string;
  applicationFeeAmount: number;
  successUrl: string;
  cancelUrl: string;
}) {
  const body: Record<string, unknown> = {
    mode: "payment",
    customer: args.customerId,
    "line_items": [{
      quantity: 1,
      "price_data": {
        currency: args.currency.toLowerCase(),
        unit_amount: args.amount,
        "product_data": { name: `Dwindle booking ${args.bookingId}` },
      },
    }],
    payment_intent_data: {
      // Funds settle on platform balance; we transfer later via /transfers.
      // `on_behalf_of` keeps the merchant-of-record context for tax purposes.
      on_behalf_of: args.professionalAccountId,
      application_fee_amount: args.applicationFeeAmount,
      transfer_group: `booking_${args.bookingId}`,
      metadata: { bookingId: args.bookingId },
    },
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    metadata: { bookingId: args.bookingId, kind: "booking" },
  };
  const s = await stripeFetch<{ id: string; url: string; payment_intent: string }>(`/checkout/sessions`, { body });
  return { sessionId: s.id, url: s.url, paymentIntentId: s.payment_intent };
}

export async function transferToConnectedAccount(args: {
  amount: number;
  currency: string;
  destinationAccountId: string;
  transferGroup: string;
  idempotencyKey: string;
}) {
  return stripeFetch<{ id: string }>("/transfers", {
    idempotencyKey: args.idempotencyKey,
    body: {
      amount: args.amount,
      currency: args.currency.toLowerCase(),
      destination: args.destinationAccountId,
      transfer_group: args.transferGroup,
    },
  });
}

export async function refundPaymentIntent(args: {
  paymentIntentId: string;
  amount?: number;
  reason?: "requested_by_customer" | "duplicate" | "fraudulent";
  idempotencyKey: string;
}) {
  return stripeFetch<{ id: string }>("/refunds", {
    idempotencyKey: args.idempotencyKey,
    body: {
      payment_intent: args.paymentIntentId,
      amount: args.amount,
      reason: args.reason ?? "requested_by_customer",
    },
  });
}

// One-off payment checkout (promotion purchases — 7.5). 7.8: Stripe Tax is
// enabled so VAT/sales tax is computed at the customer's country.
export async function createOneOffCheckout(args: {
  customerId: string;
  amount: number;
  currency: string;
  description: string;
  successUrl: string;
  cancelUrl: string;
  metadata: Record<string, string>;
}) {
  const s = await stripeFetch<{ id: string; url: string; payment_intent: string }>(`/checkout/sessions`, {
    body: {
      mode: "payment",
      customer: args.customerId,
      line_items: [{
        quantity: 1,
        price_data: {
          currency: args.currency.toLowerCase(),
          unit_amount: args.amount,
          product_data: { name: args.description },
          tax_behavior: "exclusive",
        },
      }],
      automatic_tax: { enabled: true },
      // 7.8 — Stripe emails a receipt to the customer email on every
      // successful charge. We rely on Stripe's default; no extra wiring.
      success_url: args.successUrl,
      cancel_url: args.cancelUrl,
      metadata: args.metadata,
    },
  });
  return { sessionId: s.id, url: s.url, paymentIntentId: s.payment_intent };
}

// === Webhook signature verification ===
//
// Stripe sends `Stripe-Signature: t=<ts>,v1=<hex>` headers. We recompute the
// HMAC over `<ts>.<rawBody>` with the webhook secret. Constant-time compare to
// avoid timing leaks. The raw body must be the exact bytes Stripe sent — no
// JSON re-stringify.
export function verifyWebhookSignature(rawBody: string, signatureHeader: string, secret: string): boolean {
  const parts: Record<string, string> = {};
  for (const piece of signatureHeader.split(",")) {
    const [k, v] = piece.split("=");
    if (k && v) parts[k] = v;
  }
  const ts = parts.t;
  const v1 = parts.v1;
  if (!ts || !v1) return false;
  const ageS = Math.abs(Math.floor(Date.now() / 1000) - Number(ts));
  if (Number.isNaN(ageS) || ageS > 60 * 5) return false; // 5-minute replay window
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${ts}.${rawBody}`, "utf8")
    .digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(v1, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

// Stripe Price ID lookup. We map (tier × currency) → env var so prices can be
// rotated without code changes.
export function stripePriceId(tier: PlanTier, currency: string): string | undefined {
  const tierKey = tier.replace(/-/g, "_").toUpperCase();
  return process.env[`STRIPE_PRICE_${tierKey}_${currency.toUpperCase()}`];
}

// Read a Checkout Session (used by post-checkout reconciliation when the
// browser returns before the webhook lands).
export async function retrieveCheckoutSession(sessionId: string) {
  return stripeFetch<{
    id: string;
    customer: string;
    subscription?: string;
    payment_status: string;
    metadata?: Record<string, string>;
  }>(`/checkout/sessions/${sessionId}`, { method: "GET" });
}

// Read a Subscription, expanded enough to update our cache deterministically.
export async function retrieveSubscription(subscriptionId: string) {
  return stripeFetch<{
    id: string;
    customer: string;
    status: string;
    cancel_at_period_end?: boolean;
    current_period_start?: number;
    current_period_end?: number;
    trial_end?: number | null;
    items?: { data?: { price?: { id?: string; unit_amount?: number; currency?: string; recurring?: { interval?: "month" | "year" } } }[] };
    metadata?: Record<string, string>;
  }>(`/subscriptions/${subscriptionId}`, { method: "GET" });
}
