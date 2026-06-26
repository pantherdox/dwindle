// Phase 7.1 — Provider-neutral payment types.
//
// Stripe and Razorpay are wrapped behind a single internal abstraction so the
// rest of the app — server actions, webhooks, UI — never branches on which
// provider is in use. The router in `index.ts` picks the right driver from the
// user's billing country.

export type PaymentProvider = "stripe" | "razorpay";

export type PlanTier =
  | "free"
  | "founder-pro"
  | "investor-pro"
  | "consultant-pro"
  | "enterprise";

export type SubscriptionStatus =
  | "none"
  | "trialing"
  | "active"
  | "past_due"
  | "cancelled"
  | "incomplete";

export type EscrowState =
  | "unfunded"
  | "held"
  | "released"
  | "refunded"
  | "partial-refunded";

export type PaymentKind = "subscription" | "booking" | "promotion";

// Internal abstraction over the provider's "payment intent" concept.
export type PaymentIntent = {
  id: string;                  // Provider-side ID (pi_..., order_...)
  provider: PaymentProvider;
  amount: number;              // Smallest unit (cents / paise)
  currency: string;            // ISO-4217 — "USD" | "INR"
  status: "requires_action" | "succeeded" | "failed" | "cancelled" | "processing";
  clientSecret?: string;       // For Stripe Elements
  razorpayOrderId?: string;    // For Razorpay Checkout
  kind: PaymentKind;
};

// What we get back from the provider after a charge resolves.
export type ChargeResult = {
  ok: boolean;
  providerEventId?: string;
  failureCode?: string;
  failureMessage?: string;
};

// User's resolved billing identity. Built once from the User doc + country.
export type BillingIdentity = {
  userId: string;
  email: string;
  name: string;
  country: string;             // ISO-3166 alpha-2
  provider: PaymentProvider;   // Derived from country
  stripeCustomerId?: string;
  razorpayCustomerId?: string;
  stripeAccountId?: string;    // Connect (pros only)
  razorpayAccountId?: string;  // Route (pros only)
};
