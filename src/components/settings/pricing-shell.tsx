"use client";
//
// Phase 7.6 — Pricing cards with coupon validation + checkout kick-off.
//
// Stays a client component because the coupon input is interactive. On
// "Subscribe" we hit the server action which returns a redirect URL (the
// provider's hosted Checkout). Enterprise routes to a mailto.

import { useState, useTransition } from "react";
import { Check, Sparkles, AlertTriangle } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  startSubscriptionCheckout,
  validateCoupon,
} from "@/server/actions/subscriptions";
import { cn } from "@/lib/cn";
import type { Role } from "@/lib/types";

type Card = {
  tier: "founder-pro" | "investor-pro" | "consultant-pro" | "enterprise";
  label: string;
  tagline: string;
  primaryRole: "founder" | "investor" | "consultant" | "any";
  amount: number;
  currency: string;
  interval: string;
  features: string[];
  trialEligible: boolean;
};

function fmt(amount: number, currency: string) {
  const major = amount / 100;
  if (currency === "INR") return `₹${major.toLocaleString("en-IN")}`;
  if (currency === "USD") return `$${major.toLocaleString("en-US")}`;
  return `${major.toFixed(2)} ${currency}`;
}

function roleMatchesTier(role: Role, tier: Card["tier"]): boolean {
  if (tier === "enterprise") return true;
  if (tier === "founder-pro") return role === "founder";
  if (tier === "investor-pro") return role === "investor";
  if (tier === "consultant-pro") return role === "lawyer" || role === "ca";
  return true;
}

export function PricingShell({
  cards,
  currentPlan,
  myRole,
  trialDays,
  from,
}: {
  cards: Card[];
  currentPlan: string;
  myRole: Role;
  trialDays: number;
  from?: string;
}) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [busyTier, setBusyTier] = useState<string | null>(null);
  const [coupon, setCoupon] = useState("");
  const [couponState, setCouponState] = useState<
    | { kind: "idle" }
    | { kind: "valid"; label: string }
    | { kind: "error"; message: string }
  >({ kind: "idle" });

  function checkCoupon(tier: Card["tier"]) {
    if (!coupon.trim()) return;
    setCouponState({ kind: "idle" });
    start(async () => {
      try {
        const c = await validateCoupon({ code: coupon.trim(), plan: tier });
        const label =
          c.kind === "free-months"
            ? `${c.freeMonths} month${c.freeMonths === 1 ? "" : "s"} free`
            : `${c.percentOff}% off`;
        setCouponState({ kind: "valid", label });
      } catch (e) {
        const code = (e as Error).message;
        setCouponState({
          kind: "error",
          message:
            code === "COUPON_NOT_FOUND"
              ? "Code not found"
              : code === "COUPON_EXPIRED"
              ? "Code expired"
              : code === "COUPON_EXHAUSTED"
              ? "Code fully redeemed"
              : code === "COUPON_NOT_APPLICABLE"
              ? "Code doesn't apply to this plan"
              : "Invalid code",
        });
      }
    });
  }

  function subscribe(tier: Card["tier"]) {
    setErr(null);
    setBusyTier(tier);
    start(async () => {
      try {
        if (tier === "enterprise") {
          window.location.href = "mailto:sales@dwindle.dev?subject=Enterprise%20plan";
          return;
        }
        const { url } = await startSubscriptionCheckout({
          plan: tier,
          couponCode: coupon.trim().toUpperCase() || undefined,
        });
        window.location.href = url;
      } catch (e) {
        const msg = (e as Error).message;
        setErr(
          msg.startsWith("STRIPE_PRICE_MISSING") || msg.startsWith("RAZORPAY_PLAN_MISSING")
            ? "This plan isn't fully configured yet — check back soon."
            : "Could not start checkout. Try again."
        );
      } finally {
        setBusyTier(null);
      }
    });
  }

  // Sort: cards relevant to my role first.
  const sorted = [...cards].sort((a, b) => {
    const aMine = roleMatchesTier(myRole, a.tier) ? 0 : 1;
    const bMine = roleMatchesTier(myRole, b.tier) ? 0 : 1;
    return aMine - bMine;
  });

  return (
    <div className="px-6 py-10 max-w-6xl mx-auto space-y-6">
      <div className="text-center">
        <h1 className="font-display text-4xl font-semibold">Pricing</h1>
        <p className="text-sm text-text-muted mt-2">
          {trialDays}-day free trial on all Pro plans. Cancel anytime.
        </p>
        {from && (
          <p className="text-xs text-primary mt-1">
            You hit a paywall on <span className="font-mono">{from}</span>.
          </p>
        )}
      </div>

      <div className="grid md:grid-cols-2 xl:grid-cols-4 gap-4">
        {sorted.map((c) => {
          const current = currentPlan === c.tier;
          const recommended = roleMatchesTier(myRole, c.tier) && c.tier !== "enterprise";
          return (
            <Card
              key={c.tier}
              className={cn(
                "flex flex-col",
                recommended && "border-primary/50",
                current && "ring-2 ring-accent/60"
              )}
            >
              <CardBody className="flex-1 flex flex-col gap-3">
                <div className="flex items-center gap-2 flex-wrap">
                  <div className="font-display text-xl font-semibold">{c.label}</div>
                  {recommended && !current && <Badge tone="primary">For you</Badge>}
                  {current && <Badge tone="accent">Current</Badge>}
                </div>
                <p className="text-sm text-text-muted">{c.tagline}</p>
                <div className="font-mono text-2xl">
                  {c.tier === "enterprise" ? "Custom" : fmt(c.amount, c.currency)}
                  {c.tier !== "enterprise" && (
                    <span className="text-sm text-text-dim"> / {c.interval}</span>
                  )}
                </div>
                <ul className="space-y-2 text-sm flex-1">
                  {c.features.map((f) => (
                    <li key={f} className="flex items-start gap-2">
                      <Check size={14} className="text-accent mt-0.5 shrink-0" />
                      {f}
                    </li>
                  ))}
                </ul>
                <Button
                  disabled={pending || current}
                  onClick={() => subscribe(c.tier)}
                  variant={recommended ? "primary" : "outline"}
                >
                  {current
                    ? "Active"
                    : c.tier === "enterprise"
                    ? "Contact sales"
                    : c.trialEligible
                    ? `Start ${trialDays}-day trial`
                    : "Subscribe"}
                  {busyTier === c.tier && pending && <span className="ml-1">…</span>}
                </Button>
              </CardBody>
            </Card>
          );
        })}
      </div>

      <Card>
        <CardBody className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
          <div className="size-10 rounded-xl bg-accent/15 text-accent flex items-center justify-center shrink-0">
            <Sparkles size={18} />
          </div>
          <div className="flex-1 min-w-0">
            <div className="font-medium">Have a promo code?</div>
            <p className="text-xs text-text-muted">
              Apply before subscribing. Codes stack with the free trial.
            </p>
          </div>
          <div className="flex items-center gap-2 w-full sm:w-auto">
            <Input
              value={coupon}
              onChange={(e) => setCoupon(e.target.value.toUpperCase())}
              placeholder="LAUNCH50"
              className="sm:w-40"
            />
            <Button
              size="sm"
              variant="outline"
              onClick={() => checkCoupon(sorted[0].tier)}
              disabled={pending || !coupon.trim()}
            >
              Apply
            </Button>
          </div>
        </CardBody>
        {couponState.kind === "valid" && (
          <div className="px-5 pb-4 text-xs text-accent">
            ✓ {couponState.label} will apply at checkout.
          </div>
        )}
        {couponState.kind === "error" && (
          <div className="px-5 pb-4 text-xs text-danger flex items-center gap-1">
            <AlertTriangle size={12} /> {couponState.message}
          </div>
        )}
      </Card>

      {err && (
        <div className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
          {err}
        </div>
      )}
    </div>
  );
}
