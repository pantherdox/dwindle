"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bookmark, Trash2, Bell, BellOff } from "lucide-react";
import { Card } from "@/components/ui/card";
import { deleteSavedSearch } from "@/server/actions/search";

// Phase 10.4 — saved searches panel (Investor-Pro only).
//
// Each row is also a deep-link back into Explore with the saved filters
// reapplied. The bell icon is a static indicator today — toggling alert state
// per-row is left to a follow-up since "delete + re-save with alertsEnabled
// false" already works.

export type SavedSearchRow = {
  id: string;
  name: string;
  query: string;
  filters: {
    sector?: string;
    stage?: string;
    geography?: string;
    verifiedOnly?: boolean;
    raisingOnly?: boolean;
  };
  alertsEnabled: boolean;
};

export function SavedSearches({ rows }: { rows: SavedSearchRow[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  if (rows.length === 0) {
    return (
      <Card className="p-5">
        <h3 className="font-display text-base font-semibold mb-1">Saved searches</h3>
        <p className="text-sm text-text-muted">
          Build a filter, then hit <span className="font-mono">Save search</span> to get
          deal alerts when new startups match.
        </p>
      </Card>
    );
  }

  function applyFilters(r: SavedSearchRow) {
    const p = new URLSearchParams();
    if (r.query) p.set("q", r.query);
    if (r.filters.sector) p.set("sector", r.filters.sector);
    if (r.filters.stage) p.set("stage", r.filters.stage);
    if (r.filters.geography) p.set("geography", r.filters.geography);
    if (r.filters.verifiedOnly) p.set("verifiedOnly", "1");
    if (r.filters.raisingOnly) p.set("raisingOnly", "1");
    router.push(`/explore?${p.toString()}`);
  }

  function remove(id: string) {
    if (!confirm("Delete this saved search?")) return;
    setError(null);
    start(async () => {
      try {
        await deleteSavedSearch(id);
        router.refresh();
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      }
    });
  }

  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 mb-3">
        <Bookmark size={14} className="text-primary" />
        <h3 className="font-display text-base font-semibold">Saved searches</h3>
      </div>
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li
            key={r.id}
            className={`flex items-center gap-3 py-2 ${pending ? "opacity-60" : ""}`}
          >
            <button
              onClick={() => applyFilters(r)}
              className="flex-1 min-w-0 text-left"
            >
              <div className="text-sm font-medium truncate">{r.name}</div>
              <div className="text-[11px] font-mono text-text-dim truncate">
                {[
                  r.query && `"${r.query}"`,
                  r.filters.sector,
                  r.filters.stage,
                  r.filters.geography,
                  r.filters.verifiedOnly && "verified",
                  r.filters.raisingOnly && "raising",
                ]
                  .filter(Boolean)
                  .join(" · ") || "any"}
              </div>
            </button>
            {r.alertsEnabled ? (
              <Bell size={12} className="text-accent" aria-label="Alerts on" />
            ) : (
              <BellOff size={12} className="text-text-dim" aria-label="Alerts off" />
            )}
            <button
              onClick={() => remove(r.id)}
              className="h-7 w-7 rounded hover:bg-surface-2 text-text-dim hover:text-danger inline-flex items-center justify-center"
              aria-label="Delete"
            >
              <Trash2 size={12} />
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="text-xs text-danger mt-2">{error}</p>}
    </Card>
  );
}
