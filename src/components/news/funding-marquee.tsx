"use client";
import { useEffect, useState } from "react";

// Phase 8.2 — Funding ticker. Server renders the initial set; this client
// component polls /api/news/ticker every 60s for fresh entries.
export function FundingMarquee({ initial }: { initial: string[] }) {
  const [items, setItems] = useState(initial);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const res = await fetch("/api/news/ticker", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { items?: string[] };
        if (!cancelled && Array.isArray(data.items)) setItems(data.items);
      } catch {
        // Network blips are silent — we keep the last good list.
      }
    };
    const h = setInterval(tick, 60_000);
    const onVis = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      cancelled = true;
      clearInterval(h);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  if (items.length === 0) return null;
  return (
    <div className="rounded-2xl border border-border bg-surface px-5 h-12 flex items-center gap-6 overflow-x-auto whitespace-nowrap">
      {items.map((t, i) => (
        <span key={`${t}-${i}`} className="text-sm text-text-muted font-mono">
          <span className="text-accent mr-2">●</span>
          {t}
        </span>
      ))}
    </div>
  );
}
