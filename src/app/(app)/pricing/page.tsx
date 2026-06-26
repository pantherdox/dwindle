// Phase 7.2 / 7.6 — Pricing page.
//
// Renders one card per Pro tier with the price for the user's billing
// country. Clicking "Start trial" or "Subscribe" hits the subscription
// checkout action and redirects to the provider's hosted page. The current
// plan is highlighted.
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { PricingShell } from "@/components/settings/pricing-shell";
import { loadBillingIdentity } from "@/lib/payments";
import {
  PLAN_LABEL,
  PLAN_TAGLINE,
  PLAN_FEATURE_BULLETS,
  PLAN_PRIMARY_ROLE,
  TRIAL_DAYS,
  TRIAL_ELIGIBLE,
  priceForCountry,
} from "@/lib/payments/plans";
import type { PlanTier } from "@/lib/payments/types";
import type { Role } from "@/lib/types";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, key: string) {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

export default async function PricingPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const me = await User.findById(session.user.id)
    .select("role billing")
    .lean<{ role?: Role; billing?: { plan?: PlanTier; trialUsed?: boolean } }>();
  if (!me?.role) redirect("/onboarding");
  const sp = await searchParams;

  const identity = await loadBillingIdentity(session.user.id);
  type PaidTier = "founder-pro" | "investor-pro" | "consultant-pro" | "enterprise";
  const tiers: PaidTier[] = ["founder-pro", "investor-pro", "consultant-pro", "enterprise"];
  const cards = tiers.map((tier) => {
    const price = tier === "enterprise" ? null : priceForCountry(tier, identity.country);
    return {
      tier,
      label: PLAN_LABEL[tier],
      tagline: PLAN_TAGLINE[tier],
      primaryRole: PLAN_PRIMARY_ROLE[tier],
      amount: price?.amount ?? 0,
      currency: price?.currency ?? "USD",
      interval: price?.interval ?? "month",
      features: PLAN_FEATURE_BULLETS[tier],
      trialEligible: TRIAL_ELIGIBLE.includes(tier) && !me.billing?.trialUsed,
    };
  });

  return (
    <PricingShell
      cards={cards}
      currentPlan={me.billing?.plan ?? "free"}
      myRole={me.role}
      trialDays={TRIAL_DAYS}
      from={pickStr(sp, "from")}
    />
  );
}
