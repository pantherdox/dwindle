// Phase 7.6 — Billing & invoicing.
//
// Combines:
//   - Subscription summary + actions (all users)
//   - Dunning banner if in grace
//   - GST profile (lawyers + CAs only — Phase 6.8)
//   - Marketplace payout onboarding (lawyers + CAs only — Phase 7.4)
//   - Recent invoices list (Phase 7.8)
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { BillingSettingsShell } from "@/components/settings/billing-shell";
import { SubscriptionCard } from "@/components/settings/subscription-card";
import { DunningBanner } from "@/components/settings/dunning-banner";
import { InvoicesList } from "@/components/settings/invoices-list";
import { PayoutOnboarding } from "@/components/settings/payout-onboarding";
import { CheckoutReconciler } from "@/components/settings/checkout-reconciler";
import { getMySubscription } from "@/server/actions/subscriptions";
import { listMyInvoices } from "@/server/actions/invoices";
import type { Role } from "@/lib/types";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, key: string) {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

export default async function BillingSettingsPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const me = await User.findById(session.user.id)
    .select("role consultant billing")
    .lean<{
      role?: Role;
      consultant?: { gstin?: string; billingAddress?: string };
      billing?: {
        plan?: string;
        planStatus?: string;
        inGrace?: boolean;
        graceEndsAt?: Date;
        stripeAccountId?: string;
        razorpayAccountId?: string;
        payoutsEnabled?: boolean;
        country?: string;
      };
    }>();
  if (!me) redirect("/onboarding");

  const sp = await searchParams;
  const sessionId = pickStr(sp, "session_id");

  const subscription = await getMySubscription();
  const invoices = await listMyInvoices().catch(() => []);
  const isPro = me.role === "lawyer" || me.role === "ca";

  return (
    <div className="px-6 py-6 max-w-3xl mx-auto space-y-4">
      <h1 className="text-2xl font-display">Billing</h1>
      {sessionId && <CheckoutReconciler sessionId={sessionId} />}
      <DunningBanner
        inGrace={!!me.billing?.inGrace}
        graceEndsAt={me.billing?.graceEndsAt ? me.billing.graceEndsAt.toISOString() : null}
        provider={(me.billing?.country ?? "US") === "IN" ? "razorpay" : "stripe"}
      />
      <SubscriptionCard subscription={subscription} />
      <InvoicesList invoices={invoices} />
      {isPro && (
        <>
          <PayoutOnboarding
            connected={!!(me.billing?.stripeAccountId || me.billing?.razorpayAccountId)}
            payoutsEnabled={!!me.billing?.payoutsEnabled}
            provider={(me.billing?.country ?? "US") === "IN" ? "razorpay" : "stripe"}
          />
          <BillingSettingsShell
            initial={{
              gstin: me.consultant?.gstin ?? "",
              billingAddress: me.consultant?.billingAddress ?? "",
            }}
          />
        </>
      )}
    </div>
  );
}
