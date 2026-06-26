"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { Star, X } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { VerifiedBadge } from "@/components/ui/verified";
import { cn } from "@/lib/cn";
import { Button } from "@/components/ui/button";
import { listProfessionalReviews } from "@/server/actions/reviews";

export type ProfessionalDTO = {
  id: string;
  name: string;
  role: "lawyer" | "ca";
  title: string;
  specialization: string[];
  pricingFrom: string;
  rating: number;
  ratingCount: number;
  completedBookings: number;
  verified: boolean;
  bio: string;
  registration: { label: string; value: string };
  avatarUrl?: string;
};

type StartupDTO = {
  id: string;
  name: string;
  tagline: string;
  sector: string;
  stage: string;
  geography: string;
  raising: string;
  verified: boolean;
  watching: number;
  promoted: boolean;
};

type Tab = "startups" | "lawyers" | "cas";

export function ExploreShell({
  initialTab,
  startups,
  lawyers,
  cas,
  filters,
  savedSearches,
}: {
  initialTab: Tab;
  startups: StartupDTO[];
  lawyers: ProfessionalDTO[];
  cas: ProfessionalDTO[];
  filters?: React.ReactNode;
  savedSearches?: React.ReactNode;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  const [active, setActive] = useState<ProfessionalDTO | null>(null);

  return (
    <PageGrid rightRail={tab === "startups" ? savedSearches ?? null : null}>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-3xl font-semibold">
            {tab === "startups" ? "Explore Startups" : "Professional Network"}
          </h1>
          <p className="text-sm text-text-muted mt-1">
            {tab === "startups"
              ? "Discover verified startups raising right now."
              : "Connect with verified legal and financial experts."}
          </p>
        </div>
        <div className="inline-flex rounded-xl border border-border bg-surface p-1">
          {(["startups", "lawyers", "cas"] as Tab[]).map((t) => (
            <button
              key={t}
              onClick={() => setTab(t)}
              className={cn(
                "px-4 h-9 text-sm rounded-lg transition",
                tab === t ? "bg-bg-elevated text-text" : "text-text-muted hover:text-text"
              )}
            >
              {t === "startups" ? "Startups" : t === "lawyers" ? "Lawyers" : "CAs"}
            </button>
          ))}
        </div>
      </div>

      {tab === "startups" && filters}

      {tab === "startups" ? (
        startups.length === 0 ? (
          <Card className="p-10 text-center text-text-muted">
            No startups yet — try seeding demo data.
          </Card>
        ) : (
          <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
            {startups.map((s) => (
              <Link key={s.id} href={`/startup/${s.id}`}>
                <Card className="p-5 hover:border-border-strong transition cursor-pointer h-full">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 rounded-xl bg-bg-elevated border border-border flex items-center justify-center font-mono text-sm">
                        {s.name[0]}
                      </div>
                      <div>
                        <div className="font-semibold flex items-center gap-1">
                          {s.name}
                          {s.verified && <VerifiedBadge size={12} />}
                        </div>
                        <div className="text-xs text-text-dim">{s.sector} · {s.stage}</div>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {s.promoted && <Badge tone="warning">Sponsored</Badge>}
                      <Badge tone="primary">{s.geography}</Badge>
                    </div>
                  </div>
                  <p className="text-sm text-text-muted line-clamp-2 mb-4">{s.tagline}</p>
                  <div className="pt-3 border-t border-border flex items-center justify-between">
                    <div>
                      <div className="font-mono text-[10px] tracking-widest text-text-dim">RAISING</div>
                      <div className="font-mono text-sm text-accent">{s.raising}</div>
                    </div>
                    <Badge tone="accent">{s.watching} watching</Badge>
                  </div>
                </Card>
              </Link>
            ))}
          </div>
        )
      ) : (
        (() => {
          const list = tab === "lawyers" ? lawyers : cas;
          if (list.length === 0)
            return (
              <Card className="p-10 text-center text-text-muted">
                No {tab === "lawyers" ? "lawyers" : "accountants"} yet.
              </Card>
            );
          return (
            <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
              {list.map((p) => (
                <button key={p.id} onClick={() => setActive(p)} className="text-left">
                  <Card className="p-5 hover:border-border-strong transition cursor-pointer h-full">
                    <div className="flex items-start justify-between mb-3">
                      <div className="flex items-center gap-3">
                        <Avatar name={p.name} src={p.avatarUrl} size="lg" />
                        <div>
                          <div className="font-semibold flex items-center gap-1">
                            {p.name}
                            {p.verified && <VerifiedBadge size={12} />}
                          </div>
                          <div className="text-xs text-text-dim">{p.title}</div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="inline-flex items-center gap-1 font-mono text-xs text-text-muted">
                          <Star size={12} className="fill-current text-amber-400" />
                          {p.rating > 0 ? p.rating.toFixed(1) : "New"}
                        </div>
                        {p.ratingCount > 0 && (
                          <div className="text-[10px] text-text-dim">
                            {p.completedBookings} bookings
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex flex-wrap gap-1.5 mb-4">
                      {p.specialization.map((s) => (
                        <Badge key={s}>{s}</Badge>
                      ))}
                    </div>
                    <div className="pt-3 border-t border-border">
                      <div className="font-mono text-[10px] tracking-widest text-text-dim">
                        Starting from
                      </div>
                      <div className="font-mono text-sm text-accent">{p.pricingFrom}</div>
                    </div>
                  </Card>
                </button>
              ))}
            </div>
          );
        })()
      )}

      {active && <ProfessionalDrawer pro={active} onClose={() => setActive(null)} />}
    </PageGrid>
  );
}

type DrawerReview = {
  id: string;
  rating: number;
  body: string;
  reviewer: { id: string; name: string; avatarUrl?: string } | null;
  timeAgo: string;
};

function ProfessionalDrawer({
  pro,
  onClose,
}: {
  pro: ProfessionalDTO;
  onClose: () => void;
}) {
  const [reviews, setReviews] = useState<DrawerReview[] | null>(null);
  useEffect(() => {
    let cancelled = false;
    listProfessionalReviews(pro.id)
      .then((rows) => {
        if (!cancelled) setReviews(rows);
      })
      .catch(() => {
        if (!cancelled) setReviews([]);
      });
    return () => {
      cancelled = true;
    };
  }, [pro.id]);
  return (
    <div className="fixed inset-0 z-50 flex">
      <button
        aria-label="Close"
        className="flex-1 bg-black/50 backdrop-blur-sm"
        onClick={onClose}
      />
      <div className="w-full max-w-md bg-surface border-l border-border h-full overflow-y-auto">
        <div className="p-6">
          <button
            onClick={onClose}
            className="ml-auto h-8 w-8 rounded-lg hover:bg-surface-2 inline-flex items-center justify-center text-text-muted"
          >
            <X size={18} />
          </button>
          <div className="flex flex-col items-center text-center mt-2">
            <Avatar name={pro.name} src={pro.avatarUrl} size="2xl" ring="primary" />
            <div className="mt-4 flex items-center gap-1">
              <span className="text-lg font-display font-semibold">{pro.name}</span>
              {pro.verified && <VerifiedBadge />}
            </div>
            <div className="text-primary text-sm">{pro.title}</div>
            <div className="mt-3 inline-flex items-center gap-2 px-3 h-7 rounded-full border border-accent/40 bg-accent-soft text-accent text-xs font-mono">
              {pro.registration.label}: {pro.registration.value}
            </div>
            <div className="mt-3 flex items-center gap-3 text-xs text-text-muted">
              <span className="inline-flex items-center gap-1">
                <Star size={12} className="fill-current text-amber-400" />
                {pro.rating > 0 ? `${pro.rating.toFixed(1)} (${pro.ratingCount})` : "No reviews yet"}
              </span>
              {pro.completedBookings > 0 && (
                <span>{pro.completedBookings} bookings · 4.9 avg</span>
              )}
            </div>
          </div>

          <section className="mt-6">
            <h4 className="font-display text-base font-semibold mb-2">About</h4>
            <p className="text-sm text-text-muted leading-relaxed">{pro.bio || "No bio yet."}</p>
          </section>

          <section className="mt-6">
            <h4 className="font-display text-base font-semibold mb-3">Pricing</h4>
            <div className="rounded-xl border border-border bg-bg-elevated p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="text-sm font-medium">Consultations & filings</div>
                <div className="text-xs text-text-dim">
                  Reach out to discuss scope and a quote.
                </div>
              </div>
              <div className="flex flex-col items-end gap-2">
                <div className="font-mono text-xs text-accent">{pro.pricingFrom}</div>
                <Link href={`/services?role=${pro.role}`}>
                  <Button size="sm" variant="primary">
                    Book
                  </Button>
                </Link>
              </div>
            </div>
          </section>

          <section className="mt-6">
            <h4 className="font-display text-base font-semibold mb-3">
              Reviews{" "}
              <span className="text-xs text-text-dim font-normal">
                {reviews?.length ? `· ${reviews.length}` : ""}
              </span>
            </h4>
            {reviews === null ? (
              <div className="text-xs text-text-dim">Loading…</div>
            ) : reviews.length === 0 ? (
              <div className="text-xs text-text-dim">
                No reviews yet — be the first to complete a booking with this pro.
              </div>
            ) : (
              <ul className="space-y-4">
                {reviews.slice(0, 5).map((r) => (
                  <li key={r.id} className="border-b border-border pb-3 last:border-b-0 last:pb-0">
                    <div className="flex items-center gap-2">
                      {r.reviewer && (
                        <Avatar name={r.reviewer.name} src={r.reviewer.avatarUrl} size="xs" />
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="text-xs font-medium truncate">
                          {r.reviewer?.name ?? "Founder"}
                        </div>
                        <div className="text-[10px] text-text-dim">{r.timeAgo}</div>
                      </div>
                      <div className="flex items-center gap-0.5">
                        {Array.from({ length: 5 }).map((_, i) => (
                          <Star
                            key={i}
                            size={10}
                            className={cn(
                              i < r.rating ? "text-amber-400 fill-amber-400" : "text-border"
                            )}
                          />
                        ))}
                      </div>
                    </div>
                    {r.body && (
                      <p className="text-xs text-text-muted mt-1.5 leading-relaxed">{r.body}</p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
