"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Search, Star, Clock, Sparkles } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { VerifiedBadge } from "@/components/ui/verified";
import { cn } from "@/lib/cn";
import type { ServiceCardDTO } from "@/server/actions/services";

type Filters = {
  q: string;
  category: string;
  role: "lawyer" | "ca" | "any";
  pricingModel?: "fixed" | "hourly" | "retainer";
  priceMin?: number;
  priceMax?: number;
};

export function ServicesBrowseShell({
  services,
  total,
  filters,
}: {
  services: ServiceCardDTO[];
  total: number;
  filters: Filters;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [draft, setDraft] = useState<Filters>(filters);

  function apply(next: Partial<Filters>) {
    const merged = { ...draft, ...next };
    setDraft(merged);
    const sp = new URLSearchParams();
    if (merged.q) sp.set("q", merged.q);
    if (merged.category) sp.set("category", merged.category);
    if (merged.role && merged.role !== "any") sp.set("role", merged.role);
    if (merged.pricingModel) sp.set("pricing", merged.pricingModel);
    if (merged.priceMin) sp.set("min", `${merged.priceMin}`);
    if (merged.priceMax) sp.set("max", `${merged.priceMax}`);
    start(() => router.push(`/services?${sp.toString()}`));
  }

  return (
    <PageGrid>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-3xl font-semibold">Marketplace</h1>
          <p className="text-sm text-text-muted mt-1">
            {total} packaged service{total === 1 ? "" : "s"} from verified lawyers and CAs.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/proposals/new">
            <Button variant="secondary" size="md">
              <Sparkles size={16} /> Post a brief
            </Button>
          </Link>
          <Link href="/services/manage">
            <Button variant="outline" size="md">Manage services</Button>
          </Link>
        </div>
      </div>

      <Card className="p-4 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <Search size={16} className="text-text-muted" />
          <Input
            placeholder="Search services (e.g. incorporation, term sheet)"
            value={draft.q}
            onChange={(e) => setDraft({ ...draft, q: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Enter") apply({});
            }}
          />
          <Button onClick={() => apply({})} size="md">Search</Button>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <RoleChip current={draft.role} on={(r) => apply({ role: r })} />
          <PricingChip current={draft.pricingModel} on={(p) => apply({ pricingModel: p })} />
        </div>
      </Card>

      {pending ? (
        <Card className="p-10 text-center text-text-muted">Loading…</Card>
      ) : services.length === 0 ? (
        <Card className="p-10 text-center text-text-muted">
          No services match these filters yet.
        </Card>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {services.map((s) => (
            <ServiceCard key={s.id} svc={s} />
          ))}
        </div>
      )}
    </PageGrid>
  );
}

function ServiceCard({ svc }: { svc: ServiceCardDTO }) {
  return (
    <Link href={`/services/${svc.id}`}>
      <Card className="p-5 hover:border-border-strong transition flex flex-col gap-3 h-full">
        <div className="flex items-start justify-between gap-2">
          <div className="font-display text-lg font-semibold leading-snug line-clamp-2">
            {svc.title}
          </div>
          <PricingTag svc={svc} />
        </div>
        {svc.description && (
          <p className="text-sm text-text-muted line-clamp-3">{svc.description}</p>
        )}
        {svc.deliverables.length > 0 && (
          <ul className="text-xs text-text-muted space-y-1">
            {svc.deliverables.slice(0, 3).map((d, i) => (
              <li key={i} className="flex items-center gap-1.5">
                <span className="h-1 w-1 rounded-full bg-accent" /> {d}
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-center justify-between mt-auto pt-3 border-t border-border">
          {svc.professional && (
            <div className="flex items-center gap-2 min-w-0">
              <Avatar name={svc.professional.name} src={svc.professional.avatarUrl} size="sm" />
              <div className="min-w-0">
                <div className="text-sm font-medium truncate flex items-center gap-1">
                  {svc.professional.name}
                  {svc.professional.verified && <VerifiedBadge size={12} />}
                </div>
                <div className="text-[11px] text-text-dim truncate">
                  {(svc.professional.specialization ?? []).slice(0, 2).join(" · ") ||
                    (svc.professional.role === "lawyer" ? "Lawyer" : "CA")}
                </div>
              </div>
            </div>
          )}
          <div className="text-right shrink-0">
            <div className="flex items-center gap-1 text-xs text-text-muted">
              <Star size={12} className="text-amber-400 fill-amber-400" />
              {svc.avgRating > 0 ? svc.avgRating.toFixed(1) : "New"}
              <span className="text-text-dim">· {svc.bookingsCount} done</span>
            </div>
            {svc.durationDays > 0 && (
              <div className="text-[11px] text-text-dim flex items-center gap-1 justify-end mt-1">
                <Clock size={11} /> {svc.durationDays}d SLA
              </div>
            )}
          </div>
        </div>
      </Card>
    </Link>
  );
}

function PricingTag({ svc }: { svc: ServiceCardDTO }) {
  const suffix =
    svc.pricingModel === "hourly" ? "/hr" : svc.pricingModel === "retainer" ? "/mo" : "";
  return (
    <Badge tone="primary" className="text-sm font-semibold">
      {svc.priceFormatted}{suffix}
    </Badge>
  );
}

function RoleChip({
  current,
  on,
}: {
  current: "lawyer" | "ca" | "any";
  on: (r: "lawyer" | "ca" | "any") => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-surface p-1">
      {(["any", "lawyer", "ca"] as const).map((r) => (
        <button
          key={r}
          onClick={() => on(r)}
          className={cn(
            "px-3 h-8 text-xs rounded-md transition",
            current === r ? "bg-bg-elevated text-text" : "text-text-muted hover:text-text"
          )}
        >
          {r === "any" ? "All" : r === "lawyer" ? "Lawyers" : "CAs"}
        </button>
      ))}
    </div>
  );
}

function PricingChip({
  current,
  on,
}: {
  current?: "fixed" | "hourly" | "retainer";
  on: (p?: "fixed" | "hourly" | "retainer") => void;
}) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-surface p-1">
      <button
        onClick={() => on(undefined)}
        className={cn(
          "px-3 h-8 text-xs rounded-md transition",
          !current ? "bg-bg-elevated text-text" : "text-text-muted hover:text-text"
        )}
      >
        Any pricing
      </button>
      {(["fixed", "hourly", "retainer"] as const).map((p) => (
        <button
          key={p}
          onClick={() => on(p)}
          className={cn(
            "px-3 h-8 text-xs rounded-md transition capitalize",
            current === p ? "bg-bg-elevated text-text" : "text-text-muted hover:text-text"
          )}
        >
          {p}
        </button>
      ))}
    </div>
  );
}
