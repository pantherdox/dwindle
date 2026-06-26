"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Lock, Users, Globe, ShieldCheck } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { setStartupVisibility } from "@/server/actions/my-startup";

type Visibility = "public" | "investor-only" | "unlisted";

const OPTIONS: { value: Visibility; label: string; desc: string; Icon: typeof Lock }[] = [
  {
    value: "unlisted",
    label: "Unlisted",
    desc: "Only people with the link see it. Always allowed.",
    Icon: Lock,
  },
  {
    value: "investor-only",
    label: "Investor-only",
    desc: "Visible to verified investors browsing Explore.",
    Icon: Users,
  },
  {
    value: "public",
    label: "Public",
    desc: "Anyone can find your startup in Explore.",
    Icon: Globe,
  },
];

export function VisibilityControl({
  initial,
  founderVerified,
}: {
  initial: Visibility;
  founderVerified: boolean;
}) {
  const [value, setValue] = useState<Visibility>(initial);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const change = (next: Visibility) => {
    if (next === value) return;
    setError(null);
    start(async () => {
      try {
        await setStartupVisibility({ visibility: next });
        setValue(next);
      } catch (e) {
        if (e instanceof Error && e.message === "VERIFICATION_REQUIRED") {
          setError("Complete founder verification to publish beyond Unlisted.");
        } else {
          setError(e instanceof Error ? e.message : "Failed");
        }
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <h2 className="font-semibold">Listing visibility</h2>
        <p className="text-xs text-text-muted mt-1">
          Founders can keep a draft Unlisted until verified.
        </p>
      </CardHeader>
      <CardBody className="space-y-2">
        {OPTIONS.map((o) => {
          const requiresVerified = o.value !== "unlisted";
          const disabled = pending || (requiresVerified && !founderVerified);
          const active = value === o.value;
          return (
            <button
              key={o.value}
              type="button"
              onClick={() => change(o.value)}
              disabled={disabled}
              className={
                "w-full text-left flex items-start gap-3 p-3 rounded-lg border transition " +
                (active
                  ? "border-primary bg-primary-soft/40"
                  : "border-border hover:border-border-strong") +
                (disabled && !active ? " opacity-60 cursor-not-allowed" : "")
              }
            >
              <o.Icon size={16} className="mt-0.5 text-text-muted" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium flex items-center gap-2">
                  {o.label}
                  {requiresVerified && !founderVerified && (
                    <span className="text-[10px] font-mono uppercase text-warning">
                      Verified only
                    </span>
                  )}
                </div>
                <div className="text-xs text-text-muted">{o.desc}</div>
              </div>
            </button>
          );
        })}
        {error && <p className="text-xs text-danger">{error}</p>}
        {!founderVerified && (
          <Link
            href="/settings/verification"
            className="inline-flex items-center gap-2 text-xs text-primary mt-2"
          >
            <ShieldCheck size={12} /> Complete verification to publish
          </Link>
        )}
      </CardBody>
    </Card>
  );
}
