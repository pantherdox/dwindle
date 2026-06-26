// Phase 7.2 — Subscription tier catalog.
//
// Prices match PRD §6.1. INR prices are not direct conversions — they are
// local-market prices set per the same PRD. Feature flags here are the single
// source of truth used by `requirePlan` and `<PaywallCTA>`; adding a gated
// feature means editing `PLAN_FEATURES` and nothing else.

import type { PlanTier } from "./types";

export type { PlanTier };

export const PLAN_TIERS: PlanTier[] = [
  "free",
  "founder-pro",
  "investor-pro",
  "consultant-pro",
  "enterprise",
];

// Display label for the tier (used everywhere a human sees the plan name).
export const PLAN_LABEL: Record<PlanTier, string> = {
  "free": "Free",
  "founder-pro": "Founder Pro",
  "investor-pro": "Investor Pro",
  "consultant-pro": "Consultant Pro",
  "enterprise": "Enterprise",
};

// Tagline rendered on pricing cards.
export const PLAN_TAGLINE: Record<PlanTier, string> = {
  "free": "Get started and explore.",
  "founder-pro": "Run a real raise — unlimited listings, DD Room, analytics.",
  "investor-pro": "Pro-grade deal sourcing with advanced filters and alerts.",
  "consultant-pro": "Win more work — featured profile, unlimited proposals.",
  "enterprise": "Teams, SSO, API access, and white-glove onboarding.",
};

// Which role is each plan intended for? Used to filter the pricing page so a
// founder doesn't see Investor Pro as a primary upgrade option.
export const PLAN_PRIMARY_ROLE: Record<PlanTier, "founder" | "investor" | "consultant" | "any"> = {
  "free": "any",
  "founder-pro": "founder",
  "investor-pro": "investor",
  "consultant-pro": "consultant",
  "enterprise": "any",
};

// Per-country pricing. Amounts are in smallest unit (cents / paise).
// Anything not listed defaults to USD. Numbers here drive the checkout call
// and the UI; never hard-code prices anywhere else.
export type PlanPrice = {
  amount: number;
  currency: string;
  interval: "month" | "year";
};

export const PLAN_PRICES: Record<PlanTier, { USD: PlanPrice; INR: PlanPrice } | null> = {
  "free": null,
  "founder-pro": {
    USD: { amount: 2900, currency: "USD", interval: "month" },
    INR: { amount: 199900, currency: "INR", interval: "month" }, // ₹1,999
  },
  "investor-pro": {
    USD: { amount: 4900, currency: "USD", interval: "month" },
    INR: { amount: 349900, currency: "INR", interval: "month" }, // ₹3,499
  },
  "consultant-pro": {
    USD: { amount: 3900, currency: "USD", interval: "month" },
    INR: { amount: 249900, currency: "INR", interval: "month" }, // ₹2,499
  },
  "enterprise": null,
};

// Feature keys gated by plan. Adding one here lets `requirePlan` and the
// PaywallCTA component reference it everywhere by name. The value is the
// minimum plan that unlocks it; "free" means it's never gated.
export type FeatureKey =
  | "feed.basic"
  | "startup.create.unlimited"
  | "startup.analytics"
  | "dd-room"
  | "explore.filters.advanced"
  | "deal-alerts"
  | "co-investor-view"
  | "consultant.featured"
  | "proposals.unlimited"
  | "calendar.sync"
  | "team.seats"
  | "api.access"
  | "sso";

export const PLAN_FEATURES: Record<FeatureKey, PlanTier[]> = {
  "feed.basic": ["free", "founder-pro", "investor-pro", "consultant-pro", "enterprise"],
  "startup.create.unlimited": ["founder-pro", "enterprise"],
  "startup.analytics": ["founder-pro", "enterprise"],
  "dd-room": ["founder-pro", "investor-pro", "enterprise"],
  "explore.filters.advanced": ["investor-pro", "enterprise"],
  "deal-alerts": ["investor-pro", "enterprise"],
  "co-investor-view": ["investor-pro", "enterprise"],
  "consultant.featured": ["consultant-pro", "enterprise"],
  "proposals.unlimited": ["consultant-pro", "enterprise"],
  "calendar.sync": ["consultant-pro", "enterprise"],
  "team.seats": ["enterprise"],
  "api.access": ["enterprise"],
  "sso": ["enterprise"],
};

// Plain-English bullets rendered on the pricing card.
export const PLAN_FEATURE_BULLETS: Record<PlanTier, string[]> = {
  "free": ["Basic profile", "Public feed", "1 startup listing"],
  "founder-pro": [
    "Unlimited startup listings",
    "Due Diligence Room",
    "Founder analytics dashboard",
    "Priority support",
  ],
  "investor-pro": [
    "Advanced filters in Explore",
    "Deal-flow alerts",
    "Co-investor view",
    "Saved searches",
  ],
  "consultant-pro": [
    "Featured profile placement",
    "Unlimited proposals",
    "Google Calendar sync",
    "Priority booking notifications",
  ],
  "enterprise": [
    "Team seats with shared workspace",
    "API access",
    "SSO (SAML)",
    "Dedicated onboarding manager",
  ],
};

// 14-day free trial across all Pro plans (PRD §6.1 + Phase 7.7).
export const TRIAL_DAYS = 14;
export const TRIAL_ELIGIBLE: PlanTier[] = ["founder-pro", "investor-pro", "consultant-pro"];

// Resolve which features a given plan unlocks. Used by `requirePlan`.
export function planAllows(plan: PlanTier, feature: FeatureKey): boolean {
  return PLAN_FEATURES[feature]?.includes(plan) ?? false;
}

// Pick a price for the user's billing country. Currency picks "INR" for IN,
// "USD" for everyone else.
export function priceForCountry(tier: PlanTier, country: string): PlanPrice | null {
  const prices = PLAN_PRICES[tier];
  if (!prices) return null;
  return country === "IN" ? prices.INR : prices.USD;
}

// Format a smallest-unit amount for display. Used by the pricing card and
// invoice UI.
export function formatMoney(amountMinor: number, currency: string): string {
  const major = amountMinor / 100;
  if (currency === "INR") return `₹${major.toLocaleString("en-IN")}`;
  if (currency === "USD") return `$${major.toLocaleString("en-US")}`;
  return `${major.toFixed(2)} ${currency}`;
}
