// Phase 7.2 — Razorpay webhook handler.
//
// Same shape as the Stripe handler: signature verify → idempotency lock →
// dispatch. Razorpay's event payload is shallower; the `payload` envelope
// contains an `entity` per resource type.
//
// Configure the destination URL and shared secret in Razorpay dashboard ->
// Webhooks; set RAZORPAY_WEBHOOK_SECRET to the same value.

import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { connectDB } from "@/lib/db";
import { WebhookEvent, Subscription } from "@/models/Billing";
import { verifyWebhookSignature } from "@/lib/payments/razorpay";
import {
  applySubscriptionUpserted,
  applySubscriptionCancelled,
  applyInvoicePaid,
  applyInvoicePaymentFailed,
  applyBookingEscrowHeld,
  applyBookingPaymentFailed,
  applyPromotionPaid,
  applyPayoutAccountActivated,
} from "@/server/payments/reconcile";
import type { SubscriptionStatus } from "@/lib/payments/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SUB_STATUS: Record<string, SubscriptionStatus> = {
  created: "incomplete",
  authenticated: "active",
  active: "active",
  pending: "past_due",
  halted: "past_due",
  cancelled: "cancelled",
  completed: "cancelled",
  expired: "cancelled",
  paused: "past_due",
};

type RpSub = {
  id: string;
  plan_id: string;
  customer_id: string;
  status: string;
  current_start?: number;
  current_end?: number;
  charge_at?: number;
  start_at?: number;
  end_at?: number;
  notes?: Record<string, string>;
};

async function handleSubscriptionEvent(sub: RpSub) {
  const userId = sub.notes?.userId;
  const plan = sub.notes?.plan;
  if (!userId || !plan) return;
  await applySubscriptionUpserted({
    provider: "razorpay",
    providerSubscriptionId: sub.id,
    providerCustomerId: sub.customer_id,
    providerPlanId: sub.plan_id,
    userId,
    plan: plan as "founder-pro" | "investor-pro" | "consultant-pro" | "enterprise",
    status: SUB_STATUS[sub.status] ?? "incomplete",
    currency: "INR",
    interval: "month",
    trialEndsAt: sub.start_at ? new Date(sub.start_at * 1000) : undefined,
    currentPeriodStart: sub.current_start ? new Date(sub.current_start * 1000) : undefined,
    currentPeriodEnd: sub.current_end ? new Date(sub.current_end * 1000) : undefined,
    couponCode: sub.notes?.couponCode,
  });
}

export async function POST(req: Request) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "WEBHOOK_NOT_CONFIGURED" }, { status: 500 });
  const sig = req.headers.get("x-razorpay-signature");
  if (!sig) return NextResponse.json({ error: "MISSING_SIGNATURE" }, { status: 400 });
  const raw = await req.text();
  if (!verifyWebhookSignature(raw, sig, secret)) {
    return NextResponse.json({ error: "BAD_SIGNATURE" }, { status: 400 });
  }

  let event: { event?: string; payload?: Record<string, unknown> };
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "BAD_JSON" }, { status: 400 });
  }

  // Razorpay does not send an `id` per event; we hash the body to dedupe.
  const providerEventId =
    (event as { id?: string }).id ??
    crypto.createHash("sha256").update(raw).digest("hex");

  await connectDB();
  try {
    await WebhookEvent.create({
      provider: "razorpay",
      providerEventId,
      type: event.event,
      payload: event,
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) {
      return NextResponse.json({ ok: true, duplicate: true });
    }
    throw e;
  }

  try {
    switch (event.event) {
      case "subscription.authenticated":
      case "subscription.activated":
      case "subscription.updated":
      case "subscription.charged":
      case "subscription.paused":
      case "subscription.resumed":
      case "subscription.pending":
      case "subscription.halted": {
        const sub = (event.payload?.subscription as { entity?: RpSub })?.entity;
        if (sub) await handleSubscriptionEvent(sub);
        if (event.event === "subscription.charged") {
          const subId = sub?.id;
          if (subId) await applyInvoicePaid({ provider: "razorpay", providerSubscriptionId: subId });
        }
        break;
      }
      case "subscription.cancelled":
      case "subscription.completed": {
        const sub = (event.payload?.subscription as { entity?: { id?: string } })?.entity;
        if (sub?.id) await applySubscriptionCancelled({ provider: "razorpay", providerSubscriptionId: sub.id });
        break;
      }
      case "invoice.paid": {
        const inv = event.payload?.invoice as { entity?: { subscription_id?: string } } | undefined;
        const subId = inv?.entity?.subscription_id;
        if (subId) await applyInvoicePaid({ provider: "razorpay", providerSubscriptionId: subId });
        break;
      }
      case "invoice.payment_failed":
      case "payment.failed": {
        const inv = event.payload?.invoice as { entity?: { subscription_id?: string } } | undefined;
        const subId = inv?.entity?.subscription_id;
        if (subId) await applyInvoicePaymentFailed({ provider: "razorpay", providerSubscriptionId: subId });
        // For non-subscription bookings/promotions, look at the payment notes.
        const pay = event.payload?.payment as
          | { entity?: { id?: string; notes?: { bookingId?: string; promotionId?: string; kind?: string } } }
          | undefined;
        const notes = pay?.entity?.notes;
        if (notes?.kind === "booking" && notes.bookingId) {
          await applyBookingPaymentFailed({ provider: "razorpay", bookingId: notes.bookingId });
        }
        break;
      }
      case "account.activated": {
        const acct = event.payload?.account as { entity?: { id?: string } } | undefined;
        const id = acct?.entity?.id;
        if (id) await applyPayoutAccountActivated({ provider: "razorpay", providerAccountId: id });
        break;
      }
      case "order.paid":
      case "payment.captured": {
        const pay = event.payload?.payment as
          | { entity?: { id?: string; notes?: { bookingId?: string; promotionId?: string; kind?: string } } }
          | undefined;
        const notes = pay?.entity?.notes;
        const id = pay?.entity?.id;
        if (notes?.kind === "booking" && notes.bookingId && id) {
          await applyBookingEscrowHeld({
            provider: "razorpay",
            bookingId: notes.bookingId,
            providerPaymentId: id,
          });
        } else if (notes?.kind === "promotion" && notes.promotionId && id) {
          await applyPromotionPaid({
            provider: "razorpay",
            promotionId: notes.promotionId,
            providerPaymentId: id,
          });
        }
        break;
      }
    }
  } catch (err) {
    console.error("[razorpay-webhook] handler error", err);
  }

  return NextResponse.json({ ok: true });
}
void Subscription;
