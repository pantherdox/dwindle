// Phase 7.2 — Stripe webhook handler.
//
// Routing path: /api/webhooks/stripe (configure in Stripe dashboard).
//
// Pipeline:
//   1. Read raw body — signature must verify against bytes Stripe sent.
//   2. Verify signature using STRIPE_WEBHOOK_SECRET.
//   3. Insert WebhookEvent (unique on (provider, providerEventId)). If insert
//      fails with E11000, it's a duplicate delivery — return 200 silently.
//   4. Dispatch to the appropriate reconcile.* function.
//
// We always return 200 for malformed-but-authentic events to stop Stripe
// retrying. 4xx is only for missing/bad signature.

import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { WebhookEvent } from "@/models/Billing";
import { verifyWebhookSignature } from "@/lib/payments/stripe";
import {
  applySubscriptionUpserted,
  applySubscriptionCancelled,
  applyInvoicePaid,
  applyInvoicePaymentFailed,
  applyBookingEscrowHeld,
  applyBookingPaymentFailed,
  applyPromotionPaid,
  applyPayoutAccountActivated,
  planFromMetadata,
  userIdFromMetadata,
} from "@/server/payments/reconcile";
import type { PlanTier, SubscriptionStatus } from "@/lib/payments/types";

export const runtime = "nodejs";
// Webhook body must be the raw bytes; don't let Next parse it.
export const dynamic = "force-dynamic";

const STATUS_MAP: Record<string, SubscriptionStatus> = {
  trialing: "trialing",
  active: "active",
  past_due: "past_due",
  unpaid: "past_due",
  canceled: "cancelled",
  incomplete: "incomplete",
  incomplete_expired: "cancelled",
};

type StripeSub = {
  id: string;
  customer: string;
  status: string;
  cancel_at_period_end?: boolean;
  current_period_start?: number;
  current_period_end?: number;
  trial_end?: number | null;
  items?: { data?: { price?: { id?: string; unit_amount?: number; currency?: string; recurring?: { interval?: "month" | "year" } } }[] };
  metadata?: Record<string, string>;
  discount?: { coupon?: { id?: string } };
};

async function handleSubscriptionEvent(sub: StripeSub) {
  const userId = userIdFromMetadata(sub.metadata);
  const plan = planFromMetadata(sub.metadata);
  if (!userId || !plan) return;
  const price = sub.items?.data?.[0]?.price;
  await applySubscriptionUpserted({
    provider: "stripe",
    providerSubscriptionId: sub.id,
    providerCustomerId: sub.customer,
    providerPlanId: price?.id,
    userId,
    plan,
    status: STATUS_MAP[sub.status] ?? "incomplete",
    currency: (price?.currency ?? "usd").toUpperCase(),
    amount: price?.unit_amount,
    interval: price?.recurring?.interval ?? "month",
    trialEndsAt: sub.trial_end ? new Date(sub.trial_end * 1000) : undefined,
    currentPeriodStart: sub.current_period_start ? new Date(sub.current_period_start * 1000) : undefined,
    currentPeriodEnd: sub.current_period_end ? new Date(sub.current_period_end * 1000) : undefined,
    cancelAtPeriodEnd: !!sub.cancel_at_period_end,
    couponCode: sub.discount?.coupon?.id,
  });
}

export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "WEBHOOK_NOT_CONFIGURED" }, { status: 500 });
  const sig = req.headers.get("stripe-signature");
  if (!sig) return NextResponse.json({ error: "MISSING_SIGNATURE" }, { status: 400 });
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, sig, secret)) {
    return NextResponse.json({ error: "BAD_SIGNATURE" }, { status: 400 });
  }

  let event: { id?: string; type?: string; data?: { object?: unknown } };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "BAD_JSON" }, { status: 400 });
  }

  await connectDB();
  try {
    await WebhookEvent.create({
      provider: "stripe",
      providerEventId: event.id,
      type: event.type,
      payload: event,
    });
  } catch (e) {
    // 7.2 idempotency — duplicate event ID hits the unique index.
    if ((e as { code?: number }).code === 11000) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    throw e;
  }

  try {
    const obj = event.data?.object as Record<string, unknown> | undefined;
    switch (event.type) {
      case "customer.subscription.created":
      case "customer.subscription.updated":
      case "customer.subscription.trial_will_end":
        await handleSubscriptionEvent(obj as unknown as StripeSub);
        break;
      case "customer.subscription.deleted":
        await applySubscriptionCancelled({
          provider: "stripe",
          providerSubscriptionId: (obj as { id?: string }).id ?? "",
        });
        break;
      case "invoice.paid":
        await applyInvoicePaid({
          provider: "stripe",
          providerSubscriptionId: (obj as { subscription?: string }).subscription ?? "",
          invoicePdfUrl: (obj as { invoice_pdf?: string }).invoice_pdf,
        });
        break;
      case "invoice.payment_failed":
        await applyInvoicePaymentFailed({
          provider: "stripe",
          providerSubscriptionId: (obj as { subscription?: string }).subscription ?? "",
        });
        break;
      case "checkout.session.completed": {
        // One-off charges: bookings and promotions. The PaymentIntent lives
        // under `payment_intent`; metadata tells us which kind it is.
        const session = obj as {
          payment_intent?: string;
          metadata?: { kind?: string; bookingId?: string; promotionId?: string };
        };
        const kind = session.metadata?.kind;
        if (kind === "booking" && session.metadata?.bookingId) {
          await applyBookingEscrowHeld({
            provider: "stripe",
            bookingId: session.metadata.bookingId,
            providerPaymentId: session.payment_intent ?? "",
          });
        } else if (kind === "promotion" && session.metadata?.promotionId) {
          await applyPromotionPaid({
            provider: "stripe",
            promotionId: session.metadata.promotionId,
            providerPaymentId: session.payment_intent ?? "",
          });
        }
        break;
      }
      case "account.updated": {
        const o = obj as { id?: string; payouts_enabled?: boolean };
        if (o.id && o.payouts_enabled) {
          await applyPayoutAccountActivated({ provider: "stripe", providerAccountId: o.id });
        }
        break;
      }
      case "checkout.session.async_payment_failed":
      case "payment_intent.payment_failed": {
        const o = obj as { metadata?: { bookingId?: string } };
        if (o.metadata?.bookingId) {
          await applyBookingPaymentFailed({
            provider: "stripe",
            bookingId: o.metadata.bookingId,
          });
        }
        break;
      }
    }
  } catch (err) {
    console.error("[stripe-webhook] handler error", err);
    // 200 anyway — we've recorded the event; surface the error in logs and
    // let an operator replay if needed. Returning 5xx triggers Stripe retries,
    // which double-process via the idempotency log.
  }

  return NextResponse.json({ ok: true });
}
