"use server";
//
// Phase 7.2 — Subscription server actions.
//
// User-facing entry points for subscription lifecycle. The actual provider
// state changes happen via Checkout → webhooks; these actions kick off the
// hosted-payment flow and surface portal links. Cancellation requests are
// proxied to the provider; webhooks reconcile our state.

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { User } from "@/models/User";
import { Subscription } from "@/models/Billing";
import { requireAuth, toId } from "./_util";
import {
  loadBillingIdentity,
  ensureCustomer,
  appUrl,
  stripe,
  razorpay,
} from "@/lib/payments";
import {
  PLAN_FEATURES,
  PLAN_LABEL,
  PLAN_PRICES,
  TRIAL_DAYS,
  TRIAL_ELIGIBLE,
  priceForCountry,
  type PlanTier,
} from "@/lib/payments/plans";
import { stripePriceId } from "@/lib/payments/stripe";
import { razorpayPlanId } from "@/lib/payments/razorpay";

const StartCheckout = z.object({
  plan: z.enum(["founder-pro", "investor-pro", "consultant-pro", "enterprise"]),
  couponCode: z.string().trim().toUpperCase().max(40).optional(),
});

// 7.2/7.7 — start a subscription. Returns a redirect URL the client navigates
// to. The provider's hosted page collects payment; the webhook handler is
// what actually creates our Subscription doc.
export async function startSubscriptionCheckout(input: z.infer<typeof StartCheckout>) {
  const ctx = await requireAuth();
  const { plan, couponCode } = StartCheckout.parse(input);
  if (plan === "enterprise") throw new Error("ENTERPRISE_CONTACT_SALES");

  const identity = await loadBillingIdentity(ctx.userId);
  const customerId = await ensureCustomer(identity);

  const me = await User.findById(ctx.userId).select("billing").lean<{
    billing?: { trialUsed?: boolean };
  }>();
  const trialDays =
    TRIAL_ELIGIBLE.includes(plan) && !me?.billing?.trialUsed ? TRIAL_DAYS : 0;

  const successUrl = `${appUrl()}/settings/billing?checkout=success&session_id={CHECKOUT_SESSION_ID}`;
  const cancelUrl = `${appUrl()}/settings/billing?checkout=cancelled`;

  if (identity.provider === "stripe") {
    const priceId = stripePriceId(plan, identity.country === "IN" ? "INR" : "USD");
    if (!priceId) throw new Error(`STRIPE_PRICE_MISSING:${plan}`);
    const { url } = await stripe.createSubscriptionCheckout({
      customerId,
      priceId,
      successUrl,
      cancelUrl,
      trialDays,
      couponCode,
      metadata: { userId: ctx.userId, plan },
    });
    return { url };
  } else {
    const planId = razorpayPlanId(plan, "INR");
    if (!planId) throw new Error(`RAZORPAY_PLAN_MISSING:${plan}`);
    const { paymentUrl } = await razorpay.createSubscription({
      customerId,
      planId,
      trialDays,
      notes: { userId: ctx.userId, plan },
      couponCode,
    });
    return { url: paymentUrl };
  }
}

// 7.6 — link to provider's self-serve portal. Stripe has Billing Portal;
// Razorpay's subscription model uses email links + UPI mandates, so we render
// our own management UI when the user is on Razorpay (handled in the page).
export async function getBillingPortalUrl() {
  const ctx = await requireAuth();
  const identity = await loadBillingIdentity(ctx.userId);
  if (identity.provider !== "stripe") throw new Error("NO_PORTAL_FOR_RAZORPAY");
  if (!identity.stripeCustomerId) throw new Error("NO_CUSTOMER");
  const url = await stripe.createBillingPortalSession({
    customerId: identity.stripeCustomerId,
    returnUrl: `${appUrl()}/settings/billing`,
  });
  return { url };
}

// Cancel at period end. The user keeps access until the current period ends,
// then auto-downgrades on the webhook. Acceptance criterion 2.
export async function cancelMySubscription() {
  const ctx = await requireAuth();
  const sub = await Subscription.findOne({
    user: ctx.userId,
    status: { $in: ["active", "trialing", "past_due"] },
  });
  if (!sub) throw new Error("NO_ACTIVE_SUBSCRIPTION");
  if (sub.provider === "stripe") {
    await stripe.cancelSubscription(sub.providerSubscriptionId, true);
  } else {
    await razorpay.cancelSubscription(sub.providerSubscriptionId, true);
  }
  sub.cancelAtPeriodEnd = true;
  await sub.save();
  await User.updateOne(
    { _id: ctx.userId },
    { $set: { "billing.cancelAtPeriodEnd": true } }
  );
  revalidatePath("/settings/billing");
  return { ok: true };
}

// Reactivate before period end (Stripe only; Razorpay needs a new subscribe).
export async function resumeMySubscription() {
  const ctx = await requireAuth();
  const sub = await Subscription.findOne({
    user: ctx.userId,
    status: { $in: ["active", "trialing"] },
    cancelAtPeriodEnd: true,
  });
  if (!sub) throw new Error("NOT_CANCELLED");
  if (sub.provider !== "stripe") throw new Error("RAZORPAY_RESUBSCRIBE");
  await stripe.resumeSubscription(sub.providerSubscriptionId);
  sub.cancelAtPeriodEnd = false;
  await sub.save();
  await User.updateOne(
    { _id: ctx.userId },
    { $set: { "billing.cancelAtPeriodEnd": false } }
  );
  revalidatePath("/settings/billing");
  return { ok: true };
}

// Read-only listings used by the billing page. Kept here so the page can stay
// a thin server component.
export async function getMySubscription() {
  const ctx = await requireAuth();
  const sub = await Subscription.findOne({ user: ctx.userId })
    .sort({ updatedAt: -1 })
    .lean<{
      _id?: unknown;
      provider?: "stripe" | "razorpay";
      plan?: PlanTier;
      status?: string;
      currency?: string;
      amount?: number;
      interval?: string;
      trialEndsAt?: Date;
      currentPeriodEnd?: Date;
      cancelAtPeriodEnd?: boolean;
      dunningAttempts?: number;
    }>();
  if (!sub) return null;
  return {
    id: toId(sub._id),
    provider: sub.provider ?? "stripe",
    plan: sub.plan ?? "free",
    planLabel: sub.plan ? PLAN_LABEL[sub.plan as PlanTier] : "Free",
    status: sub.status ?? "none",
    currency: sub.currency ?? "USD",
    amount: sub.amount ?? 0,
    interval: sub.interval ?? "month",
    trialEndsAt: sub.trialEndsAt ? sub.trialEndsAt.toISOString() : null,
    currentPeriodEnd: sub.currentPeriodEnd ? sub.currentPeriodEnd.toISOString() : null,
    cancelAtPeriodEnd: !!sub.cancelAtPeriodEnd,
    dunningAttempts: sub.dunningAttempts ?? 0,
  };
}

// Lightweight catalog the pricing page renders.
export async function listAvailablePlans() {
  const ctx = await requireAuth();
  const identity = await loadBillingIdentity(ctx.userId);
  const tiers: PlanTier[] = ["founder-pro", "investor-pro", "consultant-pro", "enterprise"];
  return tiers.map((tier) => {
    const price = tier === "enterprise" ? null : priceForCountry(tier, identity.country);
    return {
      tier,
      label: PLAN_LABEL[tier],
      currency: price?.currency ?? "USD",
      amount: price?.amount ?? 0,
      interval: price?.interval ?? "month",
      features: Object.entries(PLAN_FEATURES)
        .filter(([, allowed]) => allowed.includes(tier))
        .map(([key]) => key),
    };
  });
}

// 7.7 — coupon validation (called from the plan picker). Server-side: we
// only confirm the code exists, is active, and applies to the chosen plan.
// Actual discount math is enforced at checkout-creation time by the provider.
const ApplyCoupon = z.object({
  code: z.string().trim().toUpperCase().min(2).max(40),
  plan: z.enum(["founder-pro", "investor-pro", "consultant-pro", "enterprise"]),
});

export async function validateCoupon(input: z.infer<typeof ApplyCoupon>) {
  await requireAuth();
  const { code, plan } = ApplyCoupon.parse(input);
  const { Coupon } = await import("@/models/Billing");
  const c = await Coupon.findOne({ code, active: true }).lean<{
    _id?: unknown;
    code?: string;
    kind?: string;
    percentOff?: number;
    freeMonths?: number;
    appliesTo?: string[];
    maxRedemptions?: number;
    redeemed?: number;
    expiresAt?: Date;
  }>();
  if (!c) throw new Error("COUPON_NOT_FOUND");
  if (c.expiresAt && new Date(c.expiresAt) < new Date()) throw new Error("COUPON_EXPIRED");
  if (c.maxRedemptions && (c.redeemed ?? 0) >= c.maxRedemptions) throw new Error("COUPON_EXHAUSTED");
  if (c.appliesTo?.length && !c.appliesTo.includes(plan)) throw new Error("COUPON_NOT_APPLICABLE");
  return {
    code: c.code ?? "",
    kind: (c.kind as "percent" | "free-months") ?? "percent",
    percentOff: c.percentOff ?? 0,
    freeMonths: c.freeMonths ?? 0,
  };
}

void PLAN_PRICES;

// === Post-checkout reconciliation (acceptance criterion 1) ===
//
// When the browser returns from Stripe Checkout to /settings/billing?session_id=...,
// the webhook may not have arrived yet. This action does a synchronous read
// from the provider and forces our cache to update, so the user sees the
// gated feature unlock immediately in the same page render.
//
// Idempotent: if the webhook beat us here, we just re-apply the same state.
const ConfirmCheckout = z.object({ sessionId: z.string().min(3) });

export async function confirmCheckoutSession(input: z.infer<typeof ConfirmCheckout>) {
  const ctx = await requireAuth();
  const { sessionId } = ConfirmCheckout.parse(input);
  const identity = await loadBillingIdentity(ctx.userId);
  if (identity.provider !== "stripe") return { ok: true, reconciled: false };

  let session;
  try {
    session = await stripe.retrieveCheckoutSession(sessionId);
  } catch (err) {
    console.error("[subs] retrieve session failed", err);
    return { ok: false };
  }
  // Only honour sessions that belong to the caller, defence-in-depth against
  // someone forging another user's session_id.
  if (session.metadata?.userId && session.metadata.userId !== ctx.userId) {
    throw new Error("SESSION_NOT_YOURS");
  }
  if (!session.subscription) return { ok: true, reconciled: false };

  const sub = await stripe.retrieveSubscription(session.subscription);
  const { applySubscriptionUpserted } = await import("@/server/payments/reconcile");
  const plan = (session.metadata?.plan ?? sub.metadata?.plan) as PlanTier | undefined;
  if (!plan || !["founder-pro", "investor-pro", "consultant-pro", "enterprise"].includes(plan)) {
    return { ok: true, reconciled: false };
  }
  const STATUS_MAP: Record<string, "trialing" | "active" | "past_due" | "cancelled" | "incomplete"> = {
    trialing: "trialing",
    active: "active",
    past_due: "past_due",
    unpaid: "past_due",
    canceled: "cancelled",
    incomplete: "incomplete",
    incomplete_expired: "cancelled",
  };
  const price = sub.items?.data?.[0]?.price;
  await applySubscriptionUpserted({
    provider: "stripe",
    providerSubscriptionId: sub.id,
    providerCustomerId: sub.customer,
    providerPlanId: price?.id,
    userId: ctx.userId,
    plan,
    status: STATUS_MAP[sub.status] ?? "incomplete",
    currency: (price?.currency ?? "usd").toUpperCase(),
    amount: price?.unit_amount,
    interval: price?.recurring?.interval ?? "month",
    trialEndsAt: sub.trial_end ? new Date(sub.trial_end * 1000) : undefined,
    currentPeriodStart: sub.current_period_start ? new Date(sub.current_period_start * 1000) : undefined,
    currentPeriodEnd: sub.current_period_end ? new Date(sub.current_period_end * 1000) : undefined,
    cancelAtPeriodEnd: !!sub.cancel_at_period_end,
  });
  revalidatePath("/settings/billing");
  revalidatePath("/pricing");
  return { ok: true, reconciled: true };
}
