"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { setInterestStatus } from "@/server/actions/interests";
import type { DealDTO } from "@/server/actions/interests";

const FILTERS = ["All", "FinTech", "SaaS", "DeepTech", "D2C"];

export function DealKanban({ initialDeals }: { initialDeals: DealDTO[] }) {
  const [deals, setDeals] = useState<DealDTO[]>(initialDeals);
  const [filter, setFilter] = useState("All");
  const [pending, start] = useTransition();

  const visible = filter === "All" ? deals : deals.filter((d) => d.sector === filter);
  const groups = {
    watching: visible.filter((d) => d.status === "watching" || d.status === "interested"),
    "in-discussion": visible.filter((d) => d.status === "in-discussion"),
    committed: visible.filter((d) => d.status === "soft-committed" || d.status === "committed"),
  };

  const move = (deal: DealDTO, status: DealDTO["status"]) => {
    setDeals((prev) => prev.map((d) => (d.id === deal.id ? { ...d, status } : d)));
    start(async () => {
      try {
        await setInterestStatus({ startupId: deal.startupId, status });
      } catch {
        setDeals((prev) => prev.map((d) => (d.id === deal.id ? { ...d, status: deal.status } : d)));
      }
    });
  };

  return (
    <>
      <div className="flex items-center gap-2 flex-wrap">
        {FILTERS.map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            className={
              filter === f
                ? "px-4 h-9 rounded-full bg-primary text-white text-sm font-medium"
                : "px-4 h-9 rounded-full border border-border text-sm text-text-muted hover:text-text hover:border-border-strong"
            }
          >
            {f}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Column title="Watching" tone="text-text-muted" count={groups.watching.length}>
          {groups.watching.map((d) => (
            <DealCard
              key={d.id}
              deal={d}
              disabled={pending}
              onMove={(next) => move(d, next)}
              next="in-discussion"
              nextLabel="Move to Discussion"
            />
          ))}
        </Column>
        <Column title="In Discussion" tone="text-accent" count={groups["in-discussion"].length}>
          {groups["in-discussion"].map((d) => (
            <DealCard
              key={d.id}
              deal={d}
              disabled={pending}
              onMove={(next) => move(d, next)}
              next="soft-committed"
              nextLabel="Soft Commit"
            />
          ))}
        </Column>
        <Column title="Committed" tone="text-primary" count={groups.committed.length}>
          {groups.committed.map((d) => (
            <DealCard
              key={d.id}
              deal={d}
              disabled={pending}
              onMove={(next) => move(d, next)}
              next="committed"
              nextLabel="Mark Committed"
            />
          ))}
        </Column>
      </div>
    </>
  );
}

function Column({
  title,
  tone,
  count,
  children,
}: {
  title: string;
  tone: string;
  count: number;
  children: React.ReactNode;
}) {
  return (
    <div>
      <div className="flex items-center justify-between mb-3">
        <div className="flex items-center gap-2">
          <span
            className={`h-2 w-2 rounded-full ${
              tone === "text-accent"
                ? "bg-accent"
                : tone === "text-primary"
                ? "bg-primary"
                : "bg-text-muted"
            }`}
          />
          <span className="font-medium">{title}</span>
        </div>
        <span className="text-xs text-text-dim font-mono">{count}</span>
      </div>
      <div className="space-y-3">
        {count === 0 ? (
          <p className="text-xs text-text-dim px-2">Empty.</p>
        ) : (
          children
        )}
      </div>
    </div>
  );
}

function DealCard({
  deal,
  next,
  nextLabel,
  onMove,
  disabled,
}: {
  deal: DealDTO;
  next: DealDTO["status"];
  nextLabel: string;
  onMove: (next: DealDTO["status"]) => void;
  disabled?: boolean;
}) {
  return (
    <Card className="p-4 hover:border-border-strong transition">
      <Link href={`/startup/${deal.startupId}`} className="flex items-center gap-3 mb-3">
        <div className="h-8 w-8 rounded-lg bg-bg-elevated border border-border flex items-center justify-center font-mono text-xs">
          {deal.name[0]}
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate">{deal.name}</div>
          <div className="text-xs text-text-dim">{deal.sector}</div>
        </div>
      </Link>
      <div className="font-mono text-[10px] tracking-widest text-text-dim">RAISING</div>
      <div className="flex items-center justify-between">
        <div className="font-mono text-sm text-accent">{deal.raising}</div>
        <div className="text-xs text-text-dim">{deal.meta}</div>
      </div>
      <button
        onClick={() => onMove(next)}
        disabled={disabled || deal.status === next}
        className="mt-3 w-full h-8 text-xs rounded-lg border border-border hover:border-border-strong text-text-muted hover:text-text disabled:opacity-50"
      >
        {nextLabel}
      </button>
    </Card>
  );
}
