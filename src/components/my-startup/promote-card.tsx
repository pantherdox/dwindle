"use client";
//
// Phase 7.5 — Promote-this-listing card.
//
// Surfaces the available promotion packs on the founder's /my-startup page.
// Clicking a pack creates a Promotion and redirects to the provider Checkout.

import { useState, useTransition } from "react";
import { Sparkles, AlertTriangle } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { purchasePromotion } from "@/server/actions/promotions";

type Pack = { id: string; days: number; label: string; usd: number; inr: number };

export function PromoteCard({
  startupId,
  packs,
  activeUntil,
}: {
  startupId: string;
  packs: Pack[];
  activeUntil?: string | null;
}) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  function buy(packId: string) {
    setErr(null);
    start(async () => {
      try {
        const { url } = await purchasePromotion({
          startupId,
          packId: packId as "boost-3d" | "boost-7d" | "boost-30d",
        });
        window.location.href = url;
      } catch (e) {
        const code = (e as Error).message;
        if (code === "BUDGET_CAP_EXCEEDED") setErr("You've hit your monthly promotion budget cap.");
        else setErr("Could not start checkout. Try again.");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-lg font-semibold flex items-center gap-2">
          <Sparkles size={18} className="text-accent" /> Promote your startup
        </h2>
      </CardHeader>
      <CardBody className="space-y-3">
        {activeUntil && (
          <div className="flex items-center gap-2">
            <Badge tone="accent">Sponsored</Badge>
            <span className="text-xs text-text-muted">
              Active until {new Date(activeUntil).toLocaleDateString()}
            </span>
          </div>
        )}
        <p className="text-sm text-text-muted">
          Float your listing to the top of Explore for a few days. We never
          show paid placement in DD Rooms or to investors who have already
          expressed interest.
        </p>
        <div className="grid sm:grid-cols-3 gap-3">
          {packs.map((p) => (
            <button
              key={p.id}
              disabled={pending}
              onClick={() => buy(p.id)}
              className="text-left rounded-xl border border-border bg-bg-elevated p-4 hover:border-primary/40 transition disabled:opacity-50"
            >
              <div className="font-display text-base font-semibold">{p.label}</div>
              <div className="text-sm text-text-muted mt-1">${p.usd / 100}</div>
              <div className="text-xs text-text-dim">₹{(p.inr / 100).toLocaleString("en-IN")} in India</div>
            </button>
          ))}
        </div>
        {err && (
          <div className="text-xs text-danger flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
