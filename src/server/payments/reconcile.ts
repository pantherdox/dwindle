// Phase 7.2 — Webhook reconciliation.
//
// Both providers' webhooks land here as normalized events. This module is
// where the Subscription document, the cached User.billing fields, the
// booking escrow state, and the Promotion lifecycle are all updated. Webhook
// handlers should only have to:
//
//   1. Verify signature
//   2. Lock the event ID (idempotency)
//   3. Hand the event to the right `apply*` function below
//
// Anything that does multiple writes is a small helper here so the route
// handlers stay short and uniform.

import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Subscription, Promotion } from "@/models/Billing";
import { Booking, Invoice } from "@/models/Service";
import { dispatchNotification } from "@/server/actions/notifications";
import type { PlanTier, SubscriptionStatus } from "@/lib/payments/types";

function planFromMetadata(metadata: Record<string, unknown> | undefined): PlanTier | undefined {
  const v = metadata?.plan as string | undefined;
  if (!v) return undefined;
  if (["founder-pro", "investor-pro", "consultant-pro", "enterprise"].includes(v)) {
    return v as PlanTier;
  }
  return undefined;
}

function userIdFromMetadata(metadata: Record<string, unknown> | undefined): string | undefined {
  return metadata?.userId as string | undefined;
}

// ---------- Subscription lifecycle ----------

export async function applySubscriptionUpserted(args: {
  provider: "stripe" | "razorpay";
  providerSubscriptionId: string;
  providerCustomerId?: string;
  providerPlanId?: string;
  userId: string;
  plan: PlanTier;
  status: SubscriptionStatus;
  currency?: string;
  amount?: number;
  interval?: "month" | "year";
  trialEndsAt?: Date;
  currentPeriodStart?: Date;
  currentPeriodEnd?: Date;
  cancelAtPeriodEnd?: boolean;
  couponCode?: string;
}) {
  await connectDB();
  await Subscription.findOneAndUpdate(
    { providerSubscriptionId: args.providerSubscriptionId },
    {
      $set: {
        user: args.userId,
        provider: args.provider,
        providerCustomerId: args.providerCustomerId,
        providerPlanId: args.providerPlanId,
        plan: args.plan,
        status: args.status,
        currency: args.currency,
        amount: args.amount,
        interval: args.interval,
        trialEndsAt: args.trialEndsAt,
        currentPeriodStart: args.currentPeriodStart,
        currentPeriodEnd: args.currentPeriodEnd,
        cancelAtPeriodEnd: args.cancelAtPeriodEnd ?? false,
        couponCode: args.couponCode,
      },
      $setOnInsert: { dunningAttempts: 0 },
    },
    { upsert: true, new: true }
  );

  // Refresh the User cache. We only cache plan/status, not the dates.
  await User.updateOne(
    { _id: args.userId },
    {
      $set: {
        "billing.plan": args.status === "cancelled" ? "free" : args.plan,
        "billing.planStatus": args.status,
        "billing.planExpiresAt": args.currentPeriodEnd ?? null,
        "billing.cancelAtPeriodEnd": args.cancelAtPeriodEnd ?? false,
        "billing.inGrace": args.status === "past_due",
        "billing.trialUsed": args.trialEndsAt ? true : undefined,
      },
    }
  );

  if (args.status === "trialing" || args.status === "active") {
    await dispatchNotification({
      userId: args.userId,
      type: "invoiceIssued",
      payload: {
        title: `${planLabel(args.plan)} activated`,
        body: args.status === "trialing"
          ? "Your free trial is running. You can cancel anytime before it ends."
          : "Your subscription is active.",
        url: "/settings/billing",
      },
    }).catch(() => {});
  }
}

export async function applySubscriptionCancelled(args: {
  provider: "stripe" | "razorpay";
  providerSubscriptionId: string;
}) {
  await connectDB();
  const sub = await Subscription.findOneAndUpdate(
    { providerSubscriptionId: args.providerSubscriptionId },
    { $set: { status: "cancelled", cancelledAt: new Date(), cancelAtPeriodEnd: false } },
    { new: true }
  );
  if (!sub) return;
  await User.updateOne(
    { _id: sub.user },
    {
      $set: {
        "billing.plan": "free",
        "billing.planStatus": "cancelled",
        "billing.cancelAtPeriodEnd": false,
        "billing.inGrace": false,
      },
    }
  );
}

// ---------- Invoice payment ----------

export async function applyInvoicePaymentFailed(args: {
  provider: "stripe" | "razorpay";
  providerSubscriptionId: string;
}) {
  await connectDB();
  const sub = await Subscription.findOneAndUpdate(
    { providerSubscriptionId: args.providerSubscriptionId },
    { $inc: { dunningAttempts: 1 }, $set: { lastInvoiceFailureAt: new Date(), status: "past_due" } },
    { new: true }
  );
  if (!sub) return;
  // 7.9 — 3 failed attempts → auto-downgrade. The provider already stopped
  // retrying when we get this; we just reflect it in our state.
  const downgrade = (sub.dunningAttempts ?? 0) >= 3;
  await User.updateOne(
    { _id: sub.user },
    {
      $set: downgrade
        ? {
            "billing.plan": "free",
            "billing.planStatus": "cancelled",
            "billing.inGrace": false,
          }
        : {
            "billing.planStatus": "past_due",
            "billing.inGrace": true,
            "billing.graceEndsAt": new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
          },
    }
  );
  if (downgrade) {
    sub.status = "cancelled";
    sub.cancelledAt = new Date();
    await sub.save();
  }
  await dispatchNotification({
    userId: String(sub.user),
    type: "invoiceIssued",
    payload: {
      title: downgrade ? "Your subscription was cancelled" : "Payment failed",
      body: downgrade
        ? "We tried 3 times and your card kept declining. You're back on the Free plan."
        : "We'll retry shortly. Update your payment method to avoid losing access.",
      url: "/settings/billing",
    },
  }).catch(() => {});
}

export async function applyInvoicePaid(args: {
  provider: "stripe" | "razorpay";
  providerSubscriptionId: string;
  invoicePdfUrl?: string;
}) {
  await connectDB();
  const sub = await Subscription.findOneAndUpdate(
    { providerSubscriptionId: args.providerSubscriptionId },
    { $set: { status: "active", dunningAttempts: 0 } },
    { new: true }
  );
  if (!sub) return;
  await User.updateOne(
    { _id: sub.user },
    {
      $set: {
        "billing.plan": sub.plan ?? "free",
        "billing.planStatus": "active",
        "billing.inGrace": false,
      },
    }
  );
  void args.invoicePdfUrl;
}

// ---------- Booking escrow ----------

export async function applyBookingEscrowHeld(args: {
  provider: "stripe" | "razorpay";
  bookingId: string;
  providerPaymentId: string;
}) {
  await connectDB();
  await Booking.updateOne(
    { _id: args.bookingId },
    {
      $set: {
        escrowState: "held",
        stripePaymentIntentId: args.provider === "stripe" ? args.providerPaymentId : undefined,
        // For Razorpay we reuse the same field so the rest of the app stays
        // provider-agnostic; the schema name is historical.
        ...(args.provider === "razorpay"
          ? { stripePaymentIntentId: args.providerPaymentId }
          : {}),
      },
    }
  );
}

export async function applyBookingPaymentFailed(args: {
  provider: "stripe" | "razorpay";
  bookingId: string;
}) {
  await connectDB();
  const b = await Booking.findById(args.bookingId);
  if (!b) return;
  // Don't auto-cancel: founder may retry. Just record that funding failed.
  void args.provider;
  await dispatchNotification({
    userId: String(b.client),
    type: "bookingRequested",
    payload: {
      title: "Booking payment failed",
      body: "Your card was declined — try a different payment method to fund the booking.",
      url: `/bookings/${args.bookingId}`,
    },
  }).catch(() => {});
}

// ---------- Promotion ----------

export async function applyPromotionPaid(args: {
  provider: "stripe" | "razorpay";
  promotionId: string;
  providerPaymentId: string;
}) {
  await connectDB();
  const p = await Promotion.findById(args.promotionId);
  if (!p) return;
  p.status = "active";
  p.providerPaymentId = args.providerPaymentId;
  if (!p.startsAt) p.startsAt = new Date();
  await p.save();
}

// 7.4 — flip `payoutsEnabled` when the provider says the connected account
// is good to go. Stripe fires `account.updated` with `payouts_enabled=true`;
// Razorpay fires `account.activated`.
export async function applyPayoutAccountActivated(args: {
  provider: "stripe" | "razorpay";
  providerAccountId: string;
}) {
  await connectDB();
  const field =
    args.provider === "stripe" ? "billing.stripeAccountId" : "billing.razorpayAccountId";
  await User.updateOne(
    { [field]: args.providerAccountId },
    { $set: { "billing.payoutsEnabled": true } }
  );
}

function planLabel(plan: PlanTier): string {
  if (plan === "founder-pro") return "Founder Pro";
  if (plan === "investor-pro") return "Investor Pro";
  if (plan === "consultant-pro") return "Consultant Pro";
  if (plan === "enterprise") return "Enterprise";
  return "Free";
}

export { planFromMetadata, userIdFromMetadata };
void Invoice;
