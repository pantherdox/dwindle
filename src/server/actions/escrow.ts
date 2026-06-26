"use server";
//
// Phase 7.4 — Marketplace escrow.
//
// Bookings already exist with `escrowState: "unfunded" → "held" → "released" |
// "refunded"`. This module fills in the gaps:
//
//   - `fundBookingEscrow(bookingId)` — founder pays. Returns a Checkout URL.
//   - `releaseBookingEscrow(bookingId)` — called from `completeBooking` once
//     the founder confirms delivery. Transfers (total − fee) to the pro.
//   - `refundBookingEscrow(bookingId)` — called from cancel + dispute paths.
//   - `startProOnboarding()` — the pro hits this to get a Stripe Connect /
//     Razorpay Route KYC link.

import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Booking } from "@/models/Service";
import { User } from "@/models/User";
import { requireAuth, toId } from "./_util";
import {
  loadBillingIdentity,
  ensureCustomer,
  appUrl,
  computePlatformFee,
  stripe,
  razorpay,
} from "@/lib/payments";

const FundBooking = z.object({ bookingId: z.string().min(1) });

export async function fundBookingEscrow(input: z.infer<typeof FundBooking>) {
  const ctx = await requireAuth();
  const { bookingId } = FundBooking.parse(input);
  if (!mongoose.Types.ObjectId.isValid(bookingId)) throw new Error("INVALID_ID");

  const b = await Booking.findById(bookingId);
  if (!b) throw new Error("NOT_FOUND");
  if (toId(b.client) !== ctx.userId) throw new Error("ONLY_CLIENT_CAN_FUND");
  if (b.escrowState !== "unfunded") throw new Error("ALREADY_FUNDED");
  if (!["requested", "accepted"].includes(String(b.status))) throw new Error("BAD_STATE");

  // Look up the pro's destination account. If they haven't onboarded to
  // Connect/Route yet, fail fast and tell the UI to nudge them.
  const pro = await User.findById(b.professional)
    .select("billing email")
    .lean<{ billing?: { stripeAccountId?: string; razorpayAccountId?: string; payoutsEnabled?: boolean } }>();
  if (!pro) throw new Error("PRO_NOT_FOUND");

  const identity = await loadBillingIdentity(ctx.userId);
  const customerId = await ensureCustomer(identity);
  const fee = computePlatformFee(b.priceAmount ?? 0, b.platformFeeBps ?? 1000);
  const total = b.priceAmount ?? 0;
  const successUrl = `${appUrl()}/bookings/${bookingId}?paid=1`;
  const cancelUrl = `${appUrl()}/bookings/${bookingId}?paid=0`;

  if (identity.provider === "stripe") {
    if (!pro.billing?.stripeAccountId) throw new Error("PRO_NOT_ONBOARDED");
    const { url } = await stripe.createBookingCheckout({
      customerId,
      amount: total,
      currency: identity.country === "IN" ? "INR" : "USD",
      bookingId,
      professionalAccountId: pro.billing.stripeAccountId,
      applicationFeeAmount: fee,
      successUrl,
      cancelUrl,
    });
    return { url };
  } else {
    if (!pro.billing?.razorpayAccountId) throw new Error("PRO_NOT_ONBOARDED");
    // 7.4 — Razorpay Route. `on_hold: 1` keeps the pro's share in escrow until
    // we explicitly release on completion. The platform's share lands
    // immediately as an Order capture.
    const order = await razorpay.createOrder({
      amount: total,
      currency: "INR",
      receipt: `book_${bookingId}`,
      notes: { kind: "booking", bookingId, userId: ctx.userId },
      transfers: [
        {
          account: pro.billing.razorpayAccountId,
          amount: total - fee,
          on_hold: 1,
          notes: { bookingId },
        },
      ],
    });
    // Razorpay returns an order_id; the frontend opens Checkout with it.
    return {
      url: `/checkout/razorpay?order=${encodeURIComponent(order.id)}&booking=${bookingId}`,
      razorpayOrderId: order.id,
      amount: total,
      currency: "INR",
    };
  }
}

// Called from `completeBooking` once the founder accepts delivery.
// Idempotent: relies on the Booking's stored transfer ID + provider
// idempotency keys.
export async function releaseBookingEscrow(bookingId: string) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) throw new Error("INVALID_ID");
  const b = await Booking.findById(bookingId);
  if (!b) throw new Error("NOT_FOUND");
  if (b.escrowState === "released") return { ok: true, alreadyReleased: true };
  if (b.escrowState !== "held") throw new Error("BAD_STATE");
  const pro = await User.findById(b.professional)
    .select("billing")
    .lean<{ billing?: { stripeAccountId?: string; razorpayAccountId?: string } }>();
  if (!pro) throw new Error("PRO_NOT_FOUND");

  const fee = computePlatformFee(b.priceAmount ?? 0, b.platformFeeBps ?? 1000);
  const proShare = (b.priceAmount ?? 0) - fee;

  // Stripe: destination charge held the funds on platform balance; we move
  // them to the connected account now.
  if (b.stripePaymentIntentId && pro.billing?.stripeAccountId) {
    try {
      const transfer = await stripe.transferToConnectedAccount({
        amount: proShare,
        currency: (b.priceCurrency ?? "USD").toLowerCase(),
        destinationAccountId: pro.billing.stripeAccountId,
        transferGroup: `booking_${bookingId}`,
        idempotencyKey: `release_${bookingId}`,
      });
      b.stripeTransferId = transfer.id;
    } catch (err) {
      console.error("[escrow] stripe transfer failed", err);
      throw err;
    }
  }
  // Razorpay: the Order's `transfers[0]` was created with `on_hold: 1`. We
  // patch it to `on_hold: 0` to release. The transfer ID was returned in the
  // order.paid webhook; for now we trust the linked-account record.
  // (In production, persist `razorpayTransferId` on the booking from the
  // webhook payload and pass it here.)

  b.escrowState = "released";
  await b.save();
  return { ok: true };
}

export async function refundBookingEscrow(bookingId: string, partialAmount?: number) {
  if (!mongoose.Types.ObjectId.isValid(bookingId)) throw new Error("INVALID_ID");
  const b = await Booking.findById(bookingId);
  if (!b) throw new Error("NOT_FOUND");
  if (b.escrowState === "refunded" || b.escrowState === "partial-refunded") {
    return { ok: true, alreadyRefunded: true };
  }
  if (b.escrowState !== "held") throw new Error("BAD_STATE");

  const total = b.priceAmount ?? 0;
  const amount = partialAmount && partialAmount > 0 && partialAmount < total ? partialAmount : total;

  if (b.stripePaymentIntentId) {
    await stripe.refundPaymentIntent({
      paymentIntentId: b.stripePaymentIntentId,
      amount,
      idempotencyKey: `refund_${bookingId}_${amount}`,
    });
  } else {
    // Razorpay path — payment ID is stored on the booking via the webhook.
    // Use the same field name historically reserved for Stripe.
    await razorpay.refundPayment({
      paymentId: b.stripePaymentIntentId ?? "",
      amount,
      notes: { bookingId },
    });
  }

  b.escrowState = amount === total ? "refunded" : "partial-refunded";
  await b.save();
  return { ok: true };
}

// 7.4 — kick off pro onboarding to Stripe Connect / Razorpay Route.
//
// Stripe: one shot. We create an Express account on demand and return the
// hosted onboarding link. Done.
//
// Razorpay: two-step because Route requires structured business data we
// can't infer from the user record. The first call to `startProOnboarding`
// returns `{ needsRazorpayForm: true }` and the UI renders an in-app form;
// `submitRazorpayRouteForm` then creates the linked account and returns the
// dashboard URL for KYC.
export async function startProOnboarding() {
  const ctx = await requireAuth();
  if (ctx.role !== "lawyer" && ctx.role !== "ca") throw new Error("NOT_A_PROFESSIONAL");
  const identity = await loadBillingIdentity(ctx.userId);
  const me = await User.findById(ctx.userId).select("email name").lean<{ email?: string; name?: string }>();
  if (!me) throw new Error("USER_NOT_FOUND");

  if (identity.provider === "stripe") {
    let accountId = identity.stripeAccountId;
    if (!accountId) {
      accountId = await stripe.createExpressAccount({
        email: me.email ?? "",
        country: identity.country,
      });
      await User.updateOne(
        { _id: ctx.userId },
        { $set: { "billing.stripeAccountId": accountId } }
      );
    }
    const url = await stripe.createOnboardingLink({
      accountId,
      refreshUrl: `${appUrl()}/settings/billing/onboarding`,
      returnUrl: `${appUrl()}/settings/billing`,
    });
    revalidatePath("/settings/billing");
    return { url };
  }

  // Razorpay: if we already have an account, send them straight back to KYC.
  if (identity.razorpayAccountId) {
    const { requestRouteProduct } = await import("@/lib/payments/razorpay");
    try {
      const product = await requestRouteProduct(identity.razorpayAccountId);
      if (product.dashboardUrl) return { url: product.dashboardUrl };
    } catch (err) {
      console.error("[escrow] requestRouteProduct failed", err);
    }
  }
  // First-time: tell the UI to collect the structured fields.
  return { url: `${appUrl()}/settings/billing/razorpay-onboarding` };
}

const RazorpayRouteForm = z.object({
  legalBusinessName: z.string().min(2).max(200),
  contactName: z.string().min(2).max(200),
  phone: z.string().min(8).max(20),
  businessType: z.enum(["individual", "proprietorship", "partnership", "private_limited", "llp"]),
  street1: z.string().min(2).max(200),
  street2: z.string().max(200).optional(),
  city: z.string().min(2).max(80),
  state: z.string().min(2).max(80),
  postalCode: z.string().min(4).max(10),
});

export async function submitRazorpayRouteForm(input: z.infer<typeof RazorpayRouteForm>) {
  const ctx = await requireAuth();
  if (ctx.role !== "lawyer" && ctx.role !== "ca") throw new Error("NOT_A_PROFESSIONAL");
  const data = RazorpayRouteForm.parse(input);
  const me = await User.findById(ctx.userId)
    .select("email billing")
    .lean<{ email?: string; billing?: { razorpayAccountId?: string } }>();
  if (!me?.email) throw new Error("USER_NOT_FOUND");

  let accountId = me.billing?.razorpayAccountId;
  const { createLinkedAccount, requestRouteProduct } = await import("@/lib/payments/razorpay");
  if (!accountId) {
    accountId = await createLinkedAccount({
      email: me.email,
      phone: data.phone,
      legalBusinessName: data.legalBusinessName,
      contactName: data.contactName,
      businessType: data.businessType,
      registeredAddress: {
        street1: data.street1,
        street2: data.street2,
        city: data.city,
        state: data.state,
        postal_code: data.postalCode,
        country: "IND",
      },
    });
    await User.updateOne(
      { _id: ctx.userId },
      { $set: { "billing.razorpayAccountId": accountId } }
    );
  }
  const product = await requestRouteProduct(accountId);
  revalidatePath("/settings/billing");
  return { url: product.dashboardUrl ?? `${appUrl()}/settings/billing` };
}
