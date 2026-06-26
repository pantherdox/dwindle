// Phase 7.1 — Payment provider router.
//
// The rest of the app calls `getProvider(user)` and never branches on Stripe
// vs Razorpay. Routing rule: billing country == "IN" → Razorpay; everything
// else → Stripe.
//
// This file also owns "billing identity bootstrap": ensuring a user has a
// provider-side customer ID on first payment. We never create a customer
// eagerly at signup — only when they actually try to pay — so failed signups
// don't leave orphaned records on Stripe/Razorpay.

import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import * as stripe from "./stripe";
import * as razorpay from "./razorpay";
import type { BillingIdentity, PaymentProvider } from "./types";

export function providerForCountry(country: string): PaymentProvider {
  return country === "IN" ? "razorpay" : "stripe";
}

type UserBillingDoc = {
  _id: unknown;
  email?: string;
  name?: string;
  billing?: {
    country?: string;
    stripeCustomerId?: string;
    razorpayCustomerId?: string;
    stripeAccountId?: string;
    razorpayAccountId?: string;
  };
};

export async function loadBillingIdentity(userId: string): Promise<BillingIdentity> {
  await connectDB();
  const u = await User.findById(userId).select("email name billing").lean<UserBillingDoc>();
  if (!u) throw new Error("USER_NOT_FOUND");
  const country = u.billing?.country ?? "US";
  return {
    userId,
    email: u.email ?? "",
    name: u.name ?? "",
    country,
    provider: providerForCountry(country),
    stripeCustomerId: u.billing?.stripeCustomerId,
    razorpayCustomerId: u.billing?.razorpayCustomerId,
    stripeAccountId: u.billing?.stripeAccountId,
    razorpayAccountId: u.billing?.razorpayAccountId,
  };
}

// Lazily create the provider-side customer. Idempotent: subsequent calls
// return the cached ID without re-hitting the API.
export async function ensureCustomer(identity: BillingIdentity): Promise<string> {
  if (identity.provider === "stripe") {
    if (identity.stripeCustomerId) return identity.stripeCustomerId;
    const id = await stripe.createCustomer({
      email: identity.email,
      name: identity.name,
      metadata: { userId: identity.userId },
    });
    await User.updateOne(
      { _id: identity.userId },
      { $set: { "billing.stripeCustomerId": id } }
    );
    return id;
  } else {
    if (identity.razorpayCustomerId) return identity.razorpayCustomerId;
    const id = await razorpay.createCustomer({
      email: identity.email,
      name: identity.name,
      notes: { userId: identity.userId },
    });
    await User.updateOne(
      { _id: identity.userId },
      { $set: { "billing.razorpayCustomerId": id } }
    );
    return id;
  }
}

// Public app origin. Used for Checkout success/cancel URLs.
export function appUrl(): string {
  return process.env.APP_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000";
}

// 7.4 — platform fee. Default 10% (1000 bps); each professional tier may
// override (stored on the User's `consultant.platformFeeBps` if we add that;
// for now this is a flat default that the booking captures at creation).
export const DEFAULT_PLATFORM_FEE_BPS = 1000;

export function computePlatformFee(amount: number, bps = DEFAULT_PLATFORM_FEE_BPS): number {
  return Math.round((amount * bps) / 10000);
}

export { stripe, razorpay };
