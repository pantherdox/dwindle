"use client";
//
// Phase 7.9 — In-app grace-period nag.
//
// Renders only when the user is in the dunning grace window. The "Update
// payment method" button drops them into the provider portal (Stripe) or
// kicks off a new subscribe (Razorpay).

import { useTransition } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getBillingPortalUrl } from "@/server/actions/subscriptions";

export function DunningBanner({
  inGrace,
  graceEndsAt,
  provider,
}: {
  inGrace: boolean;
  graceEndsAt?: string | null;
  provider?: "stripe" | "razorpay";
}) {
  const [pending, start] = useTransition();
  if (!inGrace) return null;

  function fixPayment() {
    start(async () => {
      try {
        if (provider === "stripe") {
          const { url } = await getBillingPortalUrl();
          window.location.href = url;
        } else {
          window.location.href = "/pricing";
        }
      } catch {
        window.location.href = "/pricing";
      }
    });
  }

  return (
    <div className="rounded-2xl border border-warning/40 bg-warning/10 p-4 flex items-start gap-3">
      <AlertTriangle size={18} className="text-warning shrink-0 mt-0.5" />
      <div className="flex-1 min-w-0">
        <div className="font-medium text-warning">Your last payment failed</div>
        <p className="text-sm text-text-muted mt-1">
          We'll retry shortly. Update your payment method to keep your
          subscription active
          {graceEndsAt
            ? ` — your access ends ${new Date(graceEndsAt).toLocaleDateString()}.`
            : "."}
        </p>
      </div>
      <Button size="sm" variant="outline" onClick={fixPayment} disabled={pending}>
        Update payment
      </Button>
    </div>
  );
}
