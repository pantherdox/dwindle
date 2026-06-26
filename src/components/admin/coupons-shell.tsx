"use client";
//
// Phase 7.7 — Admin coupon CRUD.
//
// One form to add a code, one table to list and toggle existing ones. We
// intentionally don't allow deletion — soft-disable via `active: false` so
// historical redemption records stay queryable.

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Power, AlertTriangle } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { adminCreateCoupon, adminSetCouponActive } from "@/server/actions/coupons";

type Coupon = {
  id: string;
  code: string;
  kind: "percent" | "free-months";
  percentOff: number;
  freeMonths: number;
  appliesTo: string[];
  maxRedemptions: number;
  redeemed: number;
  expiresAt: string | null;
  active: boolean;
  createdAt: string;
};

const TIERS: ("founder-pro" | "investor-pro" | "consultant-pro" | "enterprise")[] = [
  "founder-pro",
  "investor-pro",
  "consultant-pro",
  "enterprise",
];

export function CouponsShell({ coupons }: { coupons: Coupon[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [kind, setKind] = useState<"percent" | "free-months">("percent");
  const [percentOff, setPercentOff] = useState("");
  const [freeMonths, setFreeMonths] = useState("");
  const [appliesTo, setAppliesTo] = useState<string[]>([]);
  const [maxRedemptions, setMaxRedemptions] = useState("");
  const [expiresAt, setExpiresAt] = useState("");

  function toggleTier(t: string) {
    setAppliesTo((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }

  function submit() {
    setErr(null);
    start(async () => {
      try {
        await adminCreateCoupon({
          code: code.trim().toUpperCase(),
          kind,
          percentOff: kind === "percent" ? Number(percentOff) || undefined : undefined,
          freeMonths: kind === "free-months" ? Number(freeMonths) || undefined : undefined,
          appliesTo: appliesTo as ("founder-pro" | "investor-pro" | "consultant-pro" | "enterprise")[],
          maxRedemptions: maxRedemptions ? Number(maxRedemptions) : undefined,
          expiresAt: expiresAt ? new Date(expiresAt).toISOString() : undefined,
        });
        setCode("");
        setPercentOff("");
        setFreeMonths("");
        setAppliesTo([]);
        setMaxRedemptions("");
        setExpiresAt("");
        router.refresh();
      } catch (e) {
        const msg = (e as Error).message;
        if ((e as { code?: number }).code === 11000 || msg.includes("E11000")) {
          setErr("That code already exists.");
        } else {
          setErr("Could not create. Check the fields.");
        }
      }
    });
  }

  function setActive(id: string, active: boolean) {
    start(async () => {
      await adminSetCouponActive({ id, active });
      router.refresh();
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <h2 className="font-display text-lg font-semibold flex items-center gap-2">
            <Plus size={18} /> New coupon
          </h2>
        </CardHeader>
        <CardBody className="space-y-3">
          <div className="grid sm:grid-cols-3 gap-3">
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Code</div>
              <Input value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="LAUNCH50" maxLength={40} />
            </label>
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Kind</div>
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as "percent" | "free-months")}
                className="h-10 w-full rounded-lg border border-border bg-bg-elevated px-3 text-sm"
              >
                <option value="percent">% off</option>
                <option value="free-months">Free months</option>
              </select>
            </label>
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">
                {kind === "percent" ? "Percent off" : "Free months"}
              </div>
              {kind === "percent" ? (
                <Input
                  type="number"
                  min={1}
                  max={100}
                  value={percentOff}
                  onChange={(e) => setPercentOff(e.target.value)}
                  placeholder="50"
                />
              ) : (
                <Input
                  type="number"
                  min={1}
                  max={36}
                  value={freeMonths}
                  onChange={(e) => setFreeMonths(e.target.value)}
                  placeholder="6"
                />
              )}
            </label>
          </div>
          <div>
            <div className="text-xs uppercase tracking-wider text-text-dim mb-2">Applies to</div>
            <div className="flex flex-wrap gap-2">
              {TIERS.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggleTier(t)}
                  className={
                    "px-3 h-8 text-xs rounded-lg border " +
                    (appliesTo.includes(t)
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border text-text-muted")
                  }
                >
                  {t}
                </button>
              ))}
            </div>
            <p className="text-[10px] text-text-dim mt-2">
              Leave empty to apply to any plan.
            </p>
          </div>
          <div className="grid sm:grid-cols-2 gap-3">
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">
                Max redemptions (optional)
              </div>
              <Input
                type="number"
                min={1}
                value={maxRedemptions}
                onChange={(e) => setMaxRedemptions(e.target.value)}
                placeholder="100"
              />
            </label>
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">
                Expires (optional)
              </div>
              <Input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
              />
            </label>
          </div>
          {err && (
            <div className="text-xs text-danger flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
            </div>
          )}
          <div className="flex items-center justify-end pt-2 border-t border-border">
            <Button onClick={submit} disabled={pending || !code.trim()}>
              Create
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-display text-lg font-semibold">Existing coupons</h2>
        </CardHeader>
        <CardBody>
          {coupons.length === 0 ? (
            <p className="text-sm text-text-muted">No coupons yet.</p>
          ) : (
            <ul className="divide-y divide-border -my-3">
              {coupons.map((c) => (
                <li key={c.id} className="py-3 flex items-center gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="font-mono text-sm">{c.code}</div>
                    <div className="text-xs text-text-muted">
                      {c.kind === "percent" ? `${c.percentOff}% off` : `${c.freeMonths} free months`}
                      {c.appliesTo.length > 0 && ` · ${c.appliesTo.join(", ")}`}
                      {c.maxRedemptions > 0 && ` · ${c.redeemed}/${c.maxRedemptions}`}
                      {c.expiresAt && ` · expires ${new Date(c.expiresAt).toLocaleDateString()}`}
                    </div>
                  </div>
                  <Badge tone={c.active ? "accent" : "neutral"}>
                    {c.active ? "Active" : "Disabled"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setActive(c.id, !c.active)}
                    disabled={pending}
                  >
                    <Power size={12} /> {c.active ? "Disable" : "Enable"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
