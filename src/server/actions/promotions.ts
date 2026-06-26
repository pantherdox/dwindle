"use server";
//
// Phase 7.5 — Promoted listings.
//
// The owner of a startup buys X days of "Sponsored" placement for $Y. We
// create a Promotion doc in `pending`, kick off Checkout, and the webhook
// flips it to `active`. The Explore rank boost reads the latest active
// promotion per startup.
//
// Budget cap: a startup can spend at most `MONTHLY_BUDGET_CAP_MINOR` per
// calendar month. The cap is checked at purchase time; it does NOT prevent
// already-active promotions from finishing their window.

import { z } from "zod";
import mongoose from "mongoose";
import { Startup } from "@/models/Startup";
import { Promotion } from "@/models/Billing";
import { requireAuth, toId } from "./_util";
import {
  loadBillingIdentity,
  ensureCustomer,
  appUrl,
  stripe,
  razorpay,
} from "@/lib/payments";

// PRD §6.1 — "promoted listings as a revenue line". The pricing here is the
// MVP table; productionising would A/B test rate cards.
//
// Each row is (days, minor currency amount). Amounts are USD; the INR row is
// scaled (~₹85/USD) and rounded to a clean price.
const PROMO_PACKS: { id: string; days: number; usd: number; inr: number; label: string }[] = [
  { id: "boost-3d", days: 3, usd: 1900, inr: 159900, label: "3-day boost" },
  { id: "boost-7d", days: 7, usd: 3900, inr: 329900, label: "7-day boost" },
  { id: "boost-30d", days: 30, usd: 12900, inr: 1099900, label: "30-day boost" },
];

const MONTHLY_BUDGET_CAP_MINOR = 50000_00; // $500 / ₹50,000 — generous cap.

export async function listPromoPacks() {
  return PROMO_PACKS;
}

const StartPromotion = z.object({
  startupId: z.string().min(1),
  packId: z.enum(["boost-3d", "boost-7d", "boost-30d"]),
});

export async function purchasePromotion(input: z.infer<typeof StartPromotion>) {
  const ctx = await requireAuth();
  const { startupId, packId } = StartPromotion.parse(input);
  if (!mongoose.Types.ObjectId.isValid(startupId)) throw new Error("INVALID_ID");

  const startup = await Startup.findById(startupId).lean<{ _id?: unknown; owner?: unknown; name?: string }>();
  if (!startup) throw new Error("STARTUP_NOT_FOUND");
  if (toId(startup.owner) !== ctx.userId) throw new Error("NOT_OWNER");

  const pack = PROMO_PACKS.find((p) => p.id === packId);
  if (!pack) throw new Error("BAD_PACK");

  const identity = await loadBillingIdentity(ctx.userId);
  const amount = identity.country === "IN" ? pack.inr : pack.usd;
  const currency = identity.country === "IN" ? "INR" : "USD";

  // Budget cap check.
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const monthSpend = await Promotion.aggregate([
    { $match: { startup: new mongoose.Types.ObjectId(startupId), createdAt: { $gte: monthStart }, status: { $in: ["active", "expired"] } } },
    { $group: { _id: null, total: { $sum: "$amountPaid" } } },
  ]);
  const spent = monthSpend[0]?.total ?? 0;
  if (spent + amount > MONTHLY_BUDGET_CAP_MINOR) {
    throw new Error("BUDGET_CAP_EXCEEDED");
  }

  const customerId = await ensureCustomer(identity);
  const startsAt = new Date();
  const endsAt = new Date(startsAt.getTime() + pack.days * 24 * 60 * 60 * 1000);

  const promo = await Promotion.create({
    startup: startupId,
    purchasedBy: ctx.userId,
    provider: identity.provider,
    status: "pending",
    amountPaid: amount,
    currency,
    startsAt,
    endsAt,
    days: pack.days,
  });

  const successUrl = `${appUrl()}/my-startup?promoted=1`;
  const cancelUrl = `${appUrl()}/my-startup?promo_cancelled=1`;

  if (identity.provider === "stripe") {
    const { url } = await stripe.createOneOffCheckout({
      customerId,
      amount,
      currency,
      description: `${startup.name ?? "Startup"} — ${pack.label}`,
      successUrl,
      cancelUrl,
      metadata: {
        kind: "promotion",
        promotionId: toId(promo._id),
        startupId,
        userId: ctx.userId,
      },
    });
    return { url };
  } else {
    const order = await razorpay.createOrder({
      amount,
      currency: "INR",
      receipt: `promo_${toId(promo._id)}`,
      notes: {
        kind: "promotion",
        promotionId: toId(promo._id),
        startupId,
        userId: ctx.userId,
      },
    });
    return {
      url: `/checkout/razorpay?order=${encodeURIComponent(order.id)}&promotion=${toId(promo._id)}`,
      razorpayOrderId: order.id,
      amount,
      currency,
    };
  }
}

export async function getActivePromotionForStartup(startupId: string) {
  if (!mongoose.Types.ObjectId.isValid(startupId)) return null;
  const now = new Date();
  return Promotion.findOne({
    startup: startupId,
    status: "active",
    startsAt: { $lte: now },
    endsAt: { $gt: now },
  })
    .sort({ endsAt: -1 })
    .lean<{ _id?: unknown; endsAt?: Date; days?: number } | null>();
}

// Used by Explore to boost ranking. Returns a Set of startup IDs that are
// currently "Sponsored". Caller pages these to the top + adds the badge.
export async function activePromotedStartupIds(): Promise<Set<string>> {
  const now = new Date();
  const rows = await Promotion.find({
    status: "active",
    startsAt: { $lte: now },
    endsAt: { $gt: now },
  })
    .select("startup")
    .lean<{ startup?: unknown }[]>();
  return new Set(rows.map((r) => toId(r.startup)).filter(Boolean));
}
