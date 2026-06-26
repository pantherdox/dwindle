"use client";
//
// Phase 7.3 — Soft paywall.
//
// Render this inline anywhere a Pro-only feature is teased to a free user.
// On mount it reports a gate-hit; clicking the button routes to /pricing with
// the feature key as a hint (the pricing page can highlight the right plan).

import { useEffect, useState } from "react";
import Link from "next/link";
import { Lock, ArrowUpRight } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { reportGateHit } from "@/server/actions/gating";

type Props = {
  feature:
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
  title?: string;
  body?: string;
  ctaLabel?: string;
  compact?: boolean;
};

export function PaywallCTA({ feature, title, body, ctaLabel = "See plans", compact }: Props) {
  const [blocked, setBlocked] = useState(true);

  useEffect(() => {
    let alive = true;
    reportGateHit({ feature })
      .then((r) => {
        if (!alive) return;
        // If the server says the user already has access, hide the card.
        if (r?.blocked === false) setBlocked(false);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [feature]);

  if (!blocked) return null;

  if (compact) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-primary/40 bg-primary-soft px-3 py-1.5 text-xs text-primary">
        <Lock size={12} />
        <span>{title ?? "Upgrade to unlock"}</span>
        <Link href={`/pricing?from=${encodeURIComponent(feature)}`} className="underline">
          {ctaLabel}
        </Link>
      </div>
    );
  }

  return (
    <Card className="border-primary/30">
      <CardBody className="flex items-start gap-4">
        <div className="size-10 rounded-xl bg-primary-soft text-primary flex items-center justify-center shrink-0">
          <Lock size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-display text-base font-semibold">{title ?? "Pro feature"}</div>
          <p className="text-sm text-text-muted mt-1">
            {body ?? "Upgrade your plan to unlock this. Cancel anytime."}
          </p>
          <div className="mt-3">
            <Link href={`/pricing?from=${encodeURIComponent(feature)}`}>
              <Button size="sm">
                {ctaLabel} <ArrowUpRight size={14} />
              </Button>
            </Link>
          </div>
        </div>
      </CardBody>
    </Card>
  );
}
