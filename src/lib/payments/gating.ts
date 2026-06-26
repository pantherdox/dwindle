// Phase 7.3 — Feature gating helpers.
//
// `requirePlan(feature)` — call from server actions. Throws PAYWALL_<feature>
// if the user's plan doesn't include it. Records a gate hit for the funnel.
//
// `userPlan(userId?)` — read the cached plan from the User doc. Cheap; the
// cache is webhook-driven so it's never wrong by more than the webhook delay.
//
// The PaywallCTA component (see `src/components/ui/paywall-cta.tsx`) also
// calls `trackGateHit` server-side via a thin action so we count UI gates
// even when the user never tries to act through them.

import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { GateHit } from "@/models/Billing";
import { auth } from "@/lib/auth";
import { PLAN_FEATURES, type FeatureKey, type PlanTier } from "./plans";

export async function userPlan(userId?: string): Promise<PlanTier> {
  if (!userId) {
    const session = await auth();
    userId = session?.user?.id;
    if (!userId) return "free";
  }
  await connectDB();
  const u = await User.findById(userId).select("billing.plan billing.planStatus billing.inGrace").lean<{
    billing?: { plan?: PlanTier; planStatus?: string; inGrace?: boolean };
  }>();
  if (!u?.billing?.plan) return "free";
  // While in grace (past_due) we still grant access — the dunning UI nags the
  // user. After 3 failures the webhook auto-downgrades to free, which lands
  // here on the next call.
  if (u.billing.planStatus === "cancelled") return "free";
  return u.billing.plan;
}

export async function requirePlan(feature: FeatureKey, userId?: string): Promise<void> {
  const plan = await userPlan(userId);
  const allowed = PLAN_FEATURES[feature] ?? [];
  if (allowed.includes(plan)) return;
  await trackGateHit({ feature, currentPlan: plan, requiredPlans: allowed, surface: "action" }).catch(() => {});
  throw new Error(`PAYWALL_${feature}`);
}

export async function planAllowsFeature(plan: PlanTier, feature: FeatureKey): Promise<boolean> {
  return (PLAN_FEATURES[feature] ?? []).includes(plan);
}

export async function trackGateHit(args: {
  feature: FeatureKey;
  currentPlan: PlanTier;
  requiredPlans: PlanTier[];
  surface: "ui" | "action";
  userId?: string;
}) {
  let user = args.userId;
  if (!user) {
    const session = await auth();
    user = session?.user?.id;
  }
  await connectDB();
  await GateHit.create({
    user,
    feature: args.feature,
    currentPlan: args.currentPlan,
    requiredPlans: args.requiredPlans,
    surface: args.surface,
  });
}
