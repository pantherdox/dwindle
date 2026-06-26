// Phase 7.1 — Razorpay driver.
//
// REST-only (no SDK). Razorpay's API uses HTTP Basic Auth with the key id and
// the secret. Endpoints documented at https://razorpay.com/docs/api/.
//
// The conceptual shape is:
//   Subscription = Plan + Customer + (auth-token) → recurring debits
//   One-off payment = Order → Razorpay Checkout → Payment
//   Route = sub-accounts for marketplace payouts
//
// Environment:
//   RAZORPAY_KEY_ID
//   RAZORPAY_KEY_SECRET
//   RAZORPAY_WEBHOOK_SECRET
//   RAZORPAY_PLAN_<TIER>_INR — e.g. RAZORPAY_PLAN_FOUNDER_PRO_INR=plan_xxx
//   APP_URL

import crypto from "node:crypto";
import type { PlanTier } from "./types";

const RP_API = "https://api.razorpay.com/v1";

function auth(): string {
  const id = process.env.RAZORPAY_KEY_ID;
  const secret = process.env.RAZORPAY_KEY_SECRET;
  if (!id || !secret) throw new Error("Razorpay credentials missing");
  return Buffer.from(`${id}:${secret}`).toString("base64");
}

async function rpFetch<T = unknown>(
  path: string,
  init: { method?: string; body?: unknown } = {}
): Promise<T> {
  const res = await fetch(`${RP_API}${path}`, {
    method: init.method ?? "POST",
    headers: {
      Authorization: `Basic ${auth()}`,
      "Content-Type": "application/json",
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
  });
  const json = await res.json();
  if (!res.ok) {
    const msg = (json as { error?: { description?: string } })?.error?.description ?? `Razorpay HTTP ${res.status}`;
    throw new Error(msg);
  }
  return json as T;
}

// === Customers ===
export async function createCustomer(args: { email: string; name: string; contact?: string; notes?: Record<string, string> }) {
  const c = await rpFetch<{ id: string }>("/customers", {
    body: {
      name: args.name,
      email: args.email,
      contact: args.contact,
      fail_existing: 0, // return existing customer if email matches
      notes: args.notes,
    },
  });
  return c.id;
}

// === Subscriptions ===
//
// Razorpay subscriptions need a plan + customer + auth. `total_count: 120`
// gives a 10-year cap (effectively perpetual until cancelled). Trial: pass
// `start_at` as a UNIX timestamp in the future — no charge happens until then.
export async function createSubscription(args: {
  customerId: string;
  planId: string;
  trialDays?: number;
  notes?: Record<string, string>;
  couponCode?: string;
}) {
  const body: Record<string, unknown> = {
    plan_id: args.planId,
    customer_id: args.customerId,
    total_count: 120,
    customer_notify: 1,
    notes: { ...(args.notes ?? {}), couponCode: args.couponCode ?? "" },
  };
  if (args.trialDays && args.trialDays > 0) {
    body.start_at = Math.floor(Date.now() / 1000) + args.trialDays * 24 * 60 * 60;
  }
  if (args.couponCode) body.offer_id = args.couponCode; // pre-created Razorpay Offer ID
  const s = await rpFetch<{ id: string; short_url: string; status: string }>("/subscriptions", { body });
  return { subscriptionId: s.id, paymentUrl: s.short_url, status: s.status };
}

export async function cancelSubscription(subscriptionId: string, atPeriodEnd = true) {
  return rpFetch(`/subscriptions/${subscriptionId}/cancel`, {
    body: { cancel_at_cycle_end: atPeriodEnd ? 1 : 0 },
  });
}

// === Orders (one-off charges) ===
//
// Bookings and promoted listings flow through Orders. The frontend uses
// Razorpay Checkout to collect payment for this order; the success webhook
// flips the booking escrow to `held`.
export async function createOrder(args: {
  amount: number;
  currency: string;
  receipt: string;
  notes: Record<string, string>;
  transfers?: { account: string; amount: number; notes?: Record<string, string>; on_hold?: 0 | 1 }[];
}) {
  const body: Record<string, unknown> = {
    amount: args.amount,
    currency: args.currency,
    receipt: args.receipt,
    notes: args.notes,
  };
  // 7.4 — Route splits. `on_hold: 1` keeps funds on Razorpay's escrow
  // balance until we explicitly release them via /transfers/{id}/release.
  if (args.transfers?.length) body.transfers = args.transfers;
  const o = await rpFetch<{ id: string; amount: number; currency: string; status: string }>("/orders", { body });
  return o;
}

// 7.4 — release a held Route transfer (called on booking completion).
export async function releaseRouteTransfer(transferId: string) {
  return rpFetch(`/transfers/${transferId}/reverse`, { body: {} }); // intentionally not used
}

export async function releaseHeldTransfer(transferId: string) {
  // The documented endpoint is /transfers/<id> with on_hold:0 via PATCH.
  return rpFetch(`/transfers/${transferId}`, { method: "PATCH", body: { on_hold: 0 } });
}

export async function refundPayment(args: {
  paymentId: string;
  amount?: number;
  notes?: Record<string, string>;
}) {
  return rpFetch<{ id: string }>(`/payments/${args.paymentId}/refund`, {
    body: { amount: args.amount, notes: args.notes ?? {} },
  });
}

// === Route (marketplace sub-accounts) ===
//
// Pros onboard as Route "linked accounts". The KYC is owned by Razorpay; we
// only store the account ID and route funds through it.
//
// The /accounts payload is large. Most fields default sensibly for an
// individual professional (lawyer / CA) which is our primary case. Anyone
// running a firm would override `type` and `legal_business_name` via the
// onboarding form.
export type LinkedAccountInput = {
  email: string;
  phone: string;
  legalBusinessName: string;
  contactName: string;
  businessType: "individual" | "partnership" | "proprietorship" | "private_limited" | "llp";
  registeredAddress: {
    street1: string;
    street2?: string;
    city: string;
    state: string;
    postal_code: string;
    country: string; // ISO alpha-3 ("IND")
  };
  // GST category 1268 = "Professional services". 1278 = "Legal services".
  // Default 1268 covers both lawyers and CAs adequately; the pro can refine
  // later in the dashboard.
  category?: string;
  subcategory?: string;
};

export async function createLinkedAccount(args: LinkedAccountInput) {
  const a = await rpFetch<{ id: string }>("/accounts", {
    body: {
      email: args.email,
      phone: args.phone,
      legal_business_name: args.legalBusinessName,
      contact_name: args.contactName,
      type: "route",
      business_type: args.businessType,
      profile: {
        category: args.category ?? "professional_services",
        subcategory: args.subcategory ?? "consulting",
        addresses: { registered: args.registeredAddress },
      },
      legal_info: {},
    },
  });
  return a.id;
}

// Step 2: enable the Route product on the account. Returns the dashboard
// URL where the pro completes KYC (Razorpay hosts the document upload).
export async function requestRouteProduct(accountId: string) {
  const r = await rpFetch<{ id: string; activation_status?: string; requested_configuration?: { dashboard?: { url?: string } } }>(
    `/accounts/${accountId}/products`,
    {
      body: {
        product_name: "route",
        tnc_accepted: true,
      },
    }
  );
  return {
    productId: r.id,
    dashboardUrl: r.requested_configuration?.dashboard?.url,
    activationStatus: r.activation_status,
  };
}

export async function getLinkedAccount(accountId: string) {
  return rpFetch<{
    id: string;
    status: string;
    activated_at?: number;
  }>(`/accounts/${accountId}`, { method: "GET" });
}

// === Webhook signature verification ===
//
// Razorpay sends `X-Razorpay-Signature: <hex>` = HMAC-SHA256(raw_body, secret).
export function verifyWebhookSignature(rawBody: string, signature: string, secret: string): boolean {
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  const a = Buffer.from(expected, "hex");
  let b: Buffer;
  try {
    b = Buffer.from(signature, "hex");
  } catch {
    return false;
  }
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function razorpayPlanId(tier: PlanTier, currency: string): string | undefined {
  if (currency !== "INR") return undefined;
  const tierKey = tier.replace(/-/g, "_").toUpperCase();
  return process.env[`RAZORPAY_PLAN_${tierKey}_INR`];
}
