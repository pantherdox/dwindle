"use client";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, useTransition } from "react";
import { ChevronDown, Check, X, Bookmark, AlertCircle } from "lucide-react";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { createSavedSearch } from "@/server/actions/search";

// Phase 10.4 — wired explore filters. Each filter writes its value to the URL
// query string; the Server Component above re-renders with the new params.
//
// `sectorOptions`/`stageOptions` are PRD-defined enums (see Startup model). We
// keep them inline here rather than fetching to avoid one round-trip on every
// filter render.

const SECTORS = [
  "SaaS",
  "Fintech",
  "AI",
  "Climate",
  "DeepTech",
  "Consumer",
  "Healthcare",
  "B2B",
  "Marketplace",
];

const STAGES = ["idea", "pre-seed", "seed", "series-a", "series-b", "growth"];

const GEOS = ["India", "US", "Europe", "SEA", "Global"];

type Filters = {
  sector?: string;
  stage?: string;
  geography?: string;
  verifiedOnly: boolean;
  raisingOnly: boolean;
  q?: string;
};

export function ExploreFilters({
  initial,
  savedSearchAllowed,
}: {
  initial: Filters;
  savedSearchAllowed: boolean;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  function pushParams(patch: Partial<Filters>) {
    const next = new URLSearchParams(params.toString());
    const merged: Record<string, unknown> = {
      sector: initial.sector,
      stage: initial.stage,
      geography: initial.geography,
      verifiedOnly: initial.verifiedOnly,
      raisingOnly: initial.raisingOnly,
      q: initial.q,
      ...patch,
    };
    for (const [k, v] of Object.entries(merged)) {
      if (v === undefined || v === null || v === "" || v === false) {
        next.delete(k);
      } else if (v === true) {
        next.set(k, "1");
      } else {
        next.set(k, String(v));
      }
    }
    start(() => router.push(`/explore?${next.toString()}`));
  }

  async function onSave() {
    setSaving(true);
    setSaveError(null);
    try {
      const name =
        prompt(
          "Name this search",
          initial.q ||
            initial.sector ||
            initial.stage ||
            "Untitled search"
        ) ?? "";
      if (!name.trim()) return;
      await createSavedSearch({
        name: name.trim(),
        query: initial.q ?? "",
        filters: {
          sector: initial.sector,
          stage: initial.stage,
          geography: initial.geography,
          verifiedOnly: initial.verifiedOnly,
          raisingOnly: initial.raisingOnly,
        },
        alertsEnabled: true,
      });
      router.refresh();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setSaveError(msg.includes("UPGRADE") ? "Upgrade to Investor Pro to save searches" : msg);
    } finally {
      setSaving(false);
    }
  }

  const anyActive =
    !!initial.sector ||
    !!initial.stage ||
    !!initial.geography ||
    initial.verifiedOnly ||
    initial.raisingOnly;

  return (
    <div className="space-y-2">
      <div className={cn("flex items-center gap-2 flex-wrap", pending && "opacity-60")}>
        <FilterChipSelect
          label="Sector"
          value={initial.sector}
          options={SECTORS}
          onSelect={(v) => pushParams({ sector: v })}
        />
        <FilterChipSelect
          label="Stage"
          value={initial.stage}
          options={STAGES}
          onSelect={(v) => pushParams({ stage: v })}
        />
        <FilterChipSelect
          label="Geography"
          value={initial.geography}
          options={GEOS}
          onSelect={(v) => pushParams({ geography: v })}
        />
        <ToggleChip
          label="Verified only"
          active={initial.verifiedOnly}
          onClick={() => pushParams({ verifiedOnly: !initial.verifiedOnly })}
        />
        <ToggleChip
          label="Raising now"
          active={initial.raisingOnly}
          onClick={() => pushParams({ raisingOnly: !initial.raisingOnly })}
        />

        {anyActive && (
          <button
            onClick={() =>
              pushParams({
                sector: undefined,
                stage: undefined,
                geography: undefined,
                verifiedOnly: false,
                raisingOnly: false,
              })
            }
            className="inline-flex items-center gap-1 h-9 px-3 rounded-lg text-text-muted hover:text-text text-xs"
          >
            <X size={12} /> Clear
          </button>
        )}

        <span className="flex-1" />
        {savedSearchAllowed ? (
          <Button
            size="sm"
            variant="outline"
            disabled={saving || (!initial.q && !anyActive)}
            onClick={onSave}
          >
            <Bookmark size={12} /> Save search
          </Button>
        ) : (
          <a
            href="/pricing?gate=deal-alerts"
            className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs text-text-muted hover:text-text border border-border"
          >
            <Bookmark size={12} /> Save search — Investor Pro
          </a>
        )}
      </div>

      {saveError && (
        <div className="inline-flex items-center gap-1.5 text-xs text-danger">
          <AlertCircle size={12} /> {saveError}
        </div>
      )}
    </div>
  );
}

function FilterChipSelect({
  label,
  value,
  options,
  onSelect,
}: {
  label: string;
  value?: string;
  options: string[];
  onSelect: (v: string | undefined) => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className={cn(
          "inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-sm",
          value
            ? "border-primary/40 bg-primary-soft text-primary"
            : "border-border bg-surface text-text-muted hover:text-text hover:border-border-strong"
        )}
      >
        {value ?? label} <ChevronDown size={14} />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-20" onClick={() => setOpen(false)} />
          <div className="absolute mt-1 z-30 min-w-[180px] bg-bg-elevated border border-border rounded-lg shadow-xl py-1">
            {value && (
              <button
                onClick={() => {
                  onSelect(undefined);
                  setOpen(false);
                }}
                className="w-full text-left px-3 py-1.5 text-xs text-text-muted hover:bg-surface-2"
              >
                Any {label.toLowerCase()}
              </button>
            )}
            {options.map((o) => (
              <button
                key={o}
                onClick={() => {
                  onSelect(o);
                  setOpen(false);
                }}
                className="w-full flex items-center justify-between text-left px-3 py-1.5 text-sm hover:bg-surface-2"
              >
                <span>{o}</span>
                {value === o && <Check size={12} className="text-primary" />}
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function ToggleChip({
  label,
  active,
  onClick,
}: {
  label: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-2 h-9 px-3 rounded-lg border text-sm",
        active
          ? "border-primary/40 bg-primary-soft text-primary"
          : "border-border bg-surface text-text-muted hover:text-text hover:border-border-strong"
      )}
    >
      {active && <Check size={14} />} {label}
    </button>
  );
}
