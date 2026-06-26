"use server";
//
// Phase 7.3 — Thin action wrapper so client components can call
// `trackGateHit` from a useEffect when the paywall CTA renders.

import { z } from "zod";
import { trackGateHit, userPlan } from "@/lib/payments/gating";
import { PLAN_FEATURES, type FeatureKey, type PlanTier } from "@/lib/payments/plans";
import { auth } from "@/lib/auth";

const FEATURE_KEYS = Object.keys(PLAN_FEATURES) as FeatureKey[];

const TrackHit = z.object({
  feature: z.enum(FEATURE_KEYS as [FeatureKey, ...FeatureKey[]]),
});

export async function reportGateHit(input: z.infer<typeof TrackHit>) {
  const { feature } = TrackHit.parse(input);
  const session = await auth();
  if (!session?.user?.id) return { ok: false };
  const plan = await userPlan(session.user.id);
  if ((PLAN_FEATURES[feature] ?? []).includes(plan)) return { ok: true, blocked: false };
  await trackGateHit({
    feature,
    currentPlan: plan,
    requiredPlans: PLAN_FEATURES[feature] ?? ([] as PlanTier[]),
    surface: "ui",
    userId: session.user.id,
  }).catch(() => {});
  return { ok: true, blocked: true };
}
