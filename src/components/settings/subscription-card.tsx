"use client";
//
// Phase 7.6 — Active subscription summary + actions.
//
// Renders the current plan, next-invoice date, and a couple of buttons:
//   - "Manage in portal"  — Stripe Customer Portal (Stripe users)
//   - "Cancel at period end" / "Resume"
// Razorpay users get a "Change plan" link to /pricing because Razorpay has no
// equivalent self-serve portal.

import { useState, useTransition } from "react";
import { CreditCard, ExternalLink } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  getBillingPortalUrl,
  cancelMySubscription,
  resumeMySubscription,
} from "@/server/actions/subscriptions";

type Props = {
  subscription: {
    id: string;
    provider: "stripe" | "razorpay";
    plan: string;
    planLabel: string;
    status: string;
    currency: string;
    amount: number;
    interval: string;
    trialEndsAt: string | null;
    currentPeriodEnd: string | null;
    cancelAtPeriodEnd: boolean;
  } | null;
};

const STATUS_TONE: Record<string, "accent" | "warning" | "danger" | "neutral"> = {
  active: "accent",
  trialing: "accent",
  past_due: "warning",
  incomplete: "warning",
  cancelled: "neutral",
};

function fmtMoney(amount: number, currency: string) {
  const major = amount / 100;
  if (currency === "INR") return `₹${major.toLocaleString("en-IN")}`;
  if (currency === "USD") return `$${major.toLocaleString("en-US")}`;
  return `${major.toFixed(2)} ${currency}`;
}

export function SubscriptionCard({ subscription }: Props) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  function manage() {
    setErr(null);
    start(async () => {
      try {
        if (subscription?.provider === "stripe") {
          const { url } = await getBillingPortalUrl();
          window.location.href = url;
        } else {
          window.location.href = "/pricing";
        }
      } catch {
        setErr("Could not open billing portal.");
      }
    });
  }

  function cancel() {
    setErr(null);
    start(async () => {
      try {
        await cancelMySubscription();
        window.location.reload();
      } catch {
        setErr("Could not cancel. Try again.");
      }
    });
  }

  function resume() {
    setErr(null);
    start(async () => {
      try {
        await resumeMySubscription();
        window.location.reload();
      } catch {
        setErr("Could not resume. Try again.");
      }
    });
  }

  if (!subscription) {
    return (
      <Card>
        <CardHeader>
          <h2 className="font-display text-lg font-semibold flex items-center gap-2">
            <CreditCard size={18} /> Plan
          </h2>
        </CardHeader>
        <CardBody className="space-y-3">
          <div className="flex items-center gap-2">
            <Badge tone="neutral">Free</Badge>
            <span className="text-sm text-text-muted">You're on the Free plan.</span>
          </div>
          <a href="/pricing">
            <Button>See plans</Button>
          </a>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-lg font-semibold flex items-center gap-2">
          <CreditCard size={18} /> Plan
        </h2>
      </CardHeader>
      <CardBody className="space-y-3">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge tone="primary">{subscription.planLabel}</Badge>
          <Badge tone={STATUS_TONE[subscription.status] ?? "neutral"}>
            {subscription.status.replace("_", " ")}
          </Badge>
          {subscription.cancelAtPeriodEnd && (
            <Badge tone="warning">Ending at period end</Badge>
          )}
        </div>
        <div className="text-sm text-text-muted">
          {subscription.amount > 0 && (
            <>
              {fmtMoney(subscription.amount, subscription.currency)} / {subscription.interval}
            </>
          )}
        </div>
        {subscription.trialEndsAt && new Date(subscription.trialEndsAt) > new Date() && (
          <div className="text-sm text-text-muted">
            Free trial ends {new Date(subscription.trialEndsAt).toLocaleDateString()}
          </div>
        )}
        {subscription.currentPeriodEnd && (
          <div className="text-sm text-text-muted">
            Next invoice {new Date(subscription.currentPeriodEnd).toLocaleDateString()}
          </div>
        )}
        {err && <div className="text-xs text-danger">{err}</div>}
        <div className="flex items-center gap-2 flex-wrap pt-2 border-t border-border">
          <Button size="sm" variant="outline" onClick={manage} disabled={pending}>
            {subscription.provider === "stripe" ? "Manage in portal" : "Change plan"}
            <ExternalLink size={12} />
          </Button>
          {subscription.cancelAtPeriodEnd ? (
            <Button size="sm" variant="ghost" onClick={resume} disabled={pending}>
              Resume
            </Button>
          ) : (
            <Button size="sm" variant="ghost" onClick={cancel} disabled={pending}>
              Cancel at period end
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
