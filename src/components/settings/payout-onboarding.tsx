"use client";
//
// Phase 7.4 — Pro payout onboarding card.
//
// Surfaces Stripe Connect / Razorpay Route onboarding. Once `payoutsEnabled`
// flips to true on the User doc (set by a Connect webhook), the card
// collapses to a success state.

import { useState, useTransition } from "react";
import { Wallet, ArrowUpRight, CheckCircle2, AlertTriangle } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { startProOnboarding } from "@/server/actions/escrow";

export function PayoutOnboarding({
  connected,
  payoutsEnabled,
  provider,
}: {
  connected: boolean;
  payoutsEnabled: boolean;
  provider: "stripe" | "razorpay";
}) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  function open() {
    setErr(null);
    start(async () => {
      try {
        const { url } = await startProOnboarding();
        window.location.href = url;
      } catch {
        setErr("Could not start onboarding. Try again.");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-lg font-semibold flex items-center gap-2">
          <Wallet size={18} /> Payouts
        </h2>
      </CardHeader>
      <CardBody className="space-y-3">
        {payoutsEnabled ? (
          <div className="flex items-center gap-2">
            <CheckCircle2 size={16} className="text-accent" />
            <span className="text-sm">Payouts are active. Funds release on every completed booking.</span>
          </div>
        ) : connected ? (
          <>
            <Badge tone="warning">Setup in progress</Badge>
            <p className="text-sm text-text-muted">
              Finish your KYC to start receiving payouts.
            </p>
            <Button size="sm" onClick={open} disabled={pending}>
              Continue onboarding <ArrowUpRight size={12} />
            </Button>
          </>
        ) : (
          <>
            <p className="text-sm text-text-muted">
              Connect your {provider === "stripe" ? "Stripe" : "Razorpay"} account
              so we can pay you when bookings complete. Funds are held in
              escrow until the client accepts delivery.
            </p>
            <Button size="sm" onClick={open} disabled={pending}>
              Connect {provider === "stripe" ? "Stripe" : "Razorpay"} <ArrowUpRight size={12} />
            </Button>
          </>
        )}
        {err && (
          <div className="text-xs text-danger flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
