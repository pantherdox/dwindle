// Phase 7.8 — Tax helpers.
//
// Two paths:
//
//   1. Stripe — `automatic_tax: { enabled: true }` on every Checkout call
//      means Stripe Tax computes the correct VAT / sales-tax for the
//      customer's country. We don't compute anything client-side; we just
//      surface the resulting line item in the receipt.
//
//   2. Razorpay — no equivalent. We add GST (18% on services) ourselves as a
//      separate Order line item when the customer is in India. For
//      subscriptions, Razorpay Plans are created with GST configured in the
//      merchant dashboard; we reference them by ID and trust that setup.
//
// This module exposes the rate + computeGST so callers don't hard-code 18%.

export const INDIA_GST_RATE = 18;

export function computeIndiaGSTMinor(subtotalMinor: number, rate = INDIA_GST_RATE): number {
  return Math.round((subtotalMinor * rate) / 100);
}

// For a given (country, currency), should we add explicit GST? Stripe-routed
// users go through Stripe Tax instead, so the answer is "no" for them.
export function needsExplicitGST(country: string): boolean {
  return country === "IN";
}
