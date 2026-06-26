"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Star, Clock, CheckCircle2, ArrowRight, Calendar, AlertTriangle } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/avatar";
import { VerifiedBadge } from "@/components/ui/verified";
import { cn } from "@/lib/cn";
import type { ServiceCardDTO } from "@/server/actions/services";
import { createBooking } from "@/server/actions/bookings";

type SlotData = { slots: string[]; slotMinutes?: number; timezone?: string };
type ReviewItem = {
  id: string;
  rating: number;
  body: string;
  reviewer: { id: string; name: string; avatarUrl?: string } | null;
  timeAgo: string;
};

export function ServiceDetailShell({
  svc,
  slots,
  reviews,
  isOwner,
}: {
  svc: ServiceCardDTO;
  slots: SlotData;
  reviews: ReviewItem[];
  isOwner: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [picked, setPicked] = useState<string | null>(null);
  const [notes, setNotes] = useState("");
  const [error, setError] = useState<string | null>(null);

  function book() {
    setError(null);
    start(async () => {
      try {
        const { id } = await createBooking({
          serviceId: svc.id,
          scheduledFor: picked ?? undefined,
          notes: notes || undefined,
        });
        router.push(`/bookings/${id}`);
      } catch (e) {
        const msg = (e as Error).message;
        setError(
          msg === "CANNOT_BOOK_OWN_SERVICE"
            ? "You can't book your own service."
            : msg === "SERVICE_NOT_AVAILABLE"
            ? "This service is no longer available."
            : "Something went wrong — try again."
        );
      }
    });
  }

  const groupedSlots = groupByDay(slots.slots);

  return (
    <PageGrid
      rightRail={
        <BookingPanel
          svc={svc}
          picked={picked}
          notes={notes}
          onNotes={setNotes}
          onBook={book}
          pending={pending}
          error={error}
          isOwner={isOwner}
        />
      }
    >
      <Card className="overflow-hidden">
        <CardHeader>
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div className="min-w-0">
              <Badge tone="primary" className="mb-2 capitalize">
                {svc.pricingModel}
              </Badge>
              <h1 className="font-display text-3xl font-semibold leading-tight">{svc.title}</h1>
              {svc.professional && (
                <div className="mt-3 flex items-center gap-3">
                  <Avatar
                    name={svc.professional.name}
                    src={svc.professional.avatarUrl}
                    size="md"
                  />
                  <div>
                    <div className="text-sm font-medium flex items-center gap-1">
                      {svc.professional.name}
                      {svc.professional.verified && <VerifiedBadge size={14} />}
                    </div>
                    <div className="text-xs text-text-dim">
                      {(svc.professional.specialization ?? []).join(" · ") ||
                        (svc.professional.role === "lawyer" ? "Corporate Lawyer" : "Chartered Accountant")}
                    </div>
                  </div>
                </div>
              )}
            </div>
            <div className="text-right">
              <div className="text-xs text-text-muted">Starting at</div>
              <div className="font-display text-3xl font-semibold text-primary">
                {svc.priceFormatted}
                {svc.pricingModel === "hourly" && <span className="text-base">/hr</span>}
                {svc.pricingModel === "retainer" && <span className="text-base">/mo</span>}
              </div>
              <div className="flex items-center gap-1 justify-end text-xs text-text-muted mt-1">
                <Star size={12} className="text-amber-400 fill-amber-400" />
                {svc.avgRating > 0 ? `${svc.avgRating.toFixed(1)} · ${svc.ratingCount} reviews` : "New to Dwindle"}
              </div>
              <div className="text-[11px] text-text-dim mt-0.5">{svc.bookingsCount} bookings · 4.9 avg</div>
            </div>
          </div>
        </CardHeader>
        <CardBody>
          {svc.description && (
            <p className="text-sm text-text leading-relaxed whitespace-pre-wrap">
              {svc.description}
            </p>
          )}
          {svc.deliverables.length > 0 && (
            <div className="mt-6">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-2">What you get</div>
              <ul className="grid sm:grid-cols-2 gap-2">
                {svc.deliverables.map((d, i) => (
                  <li key={i} className="flex items-start gap-2 text-sm">
                    <CheckCircle2 size={16} className="text-accent shrink-0 mt-0.5" /> {d}
                  </li>
                ))}
              </ul>
            </div>
          )}
          {svc.durationDays > 0 && (
            <div className="mt-6 flex items-center gap-2 text-sm text-text-muted">
              <Clock size={14} /> Typical delivery: <span className="text-text">{svc.durationDays} days</span>
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-semibold">Pick a time</h2>
            <span className="text-xs text-text-dim">{slots.timezone}</span>
          </div>
        </CardHeader>
        <CardBody>
          {groupedSlots.length === 0 ? (
            <div className="text-sm text-text-muted">
              No bookable slots in the next 14 days. You can still send a request — the professional will reply with a time.
            </div>
          ) : (
            <div className="space-y-4 max-h-[460px] overflow-y-auto pr-2">
              {groupedSlots.map(({ day, slots }) => (
                <div key={day}>
                  <div className="text-xs text-text-muted mb-2 flex items-center gap-2">
                    <Calendar size={12} /> {day}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {slots.map((iso) => (
                      <button
                        key={iso}
                        onClick={() => setPicked(iso)}
                        className={cn(
                          "h-9 px-3 rounded-md border text-xs transition",
                          picked === iso
                            ? "bg-primary border-primary text-white"
                            : "border-border text-text-muted hover:border-border-strong hover:text-text"
                        )}
                      >
                        {formatTime(iso)}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h2 className="font-display text-xl font-semibold">
            Reviews{" "}
            <span className="text-sm text-text-dim font-normal">
              ({svc.ratingCount})
            </span>
          </h2>
        </CardHeader>
        <CardBody>
          {reviews.length === 0 ? (
            <div className="text-sm text-text-muted">No reviews yet — be the first to book and review.</div>
          ) : (
            <ul className="space-y-4">
              {reviews.slice(0, 5).map((r) => (
                <li key={r.id} className="border-b border-border pb-4 last:border-b-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    {r.reviewer && (
                      <Avatar
                        name={r.reviewer.name}
                        src={r.reviewer.avatarUrl}
                        size="sm"
                      />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium">{r.reviewer?.name ?? "Founder"}</div>
                      <div className="text-[11px] text-text-dim">{r.timeAgo}</div>
                    </div>
                    <div className="flex items-center gap-0.5">
                      {Array.from({ length: 5 }).map((_, i) => (
                        <Star
                          key={i}
                          size={12}
                          className={cn(
                            i < r.rating ? "text-amber-400 fill-amber-400" : "text-border"
                          )}
                        />
                      ))}
                    </div>
                  </div>
                  {r.body && <p className="text-sm text-text-muted mt-2 leading-relaxed">{r.body}</p>}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      {isOwner && (
        <Card className="border-warning/40 bg-warning/10">
          <CardBody>
            <div className="flex items-start gap-3 text-sm">
              <AlertTriangle size={18} className="text-warning shrink-0 mt-0.5" />
              <div>
                You own this service. Manage availability and pricing in{" "}
                <Link href="/services/manage" className="underline text-warning">
                  /services/manage
                </Link>
                .
              </div>
            </div>
          </CardBody>
        </Card>
      )}
    </PageGrid>
  );
}

function BookingPanel({
  svc,
  picked,
  notes,
  onNotes,
  onBook,
  pending,
  error,
  isOwner,
}: {
  svc: ServiceCardDTO;
  picked: string | null;
  notes: string;
  onNotes: (v: string) => void;
  onBook: () => void;
  pending: boolean;
  error: string | null;
  isOwner: boolean;
}) {
  return (
    <Card>
      <CardHeader>
        <div className="text-xs text-text-muted uppercase tracking-wider">Book this service</div>
        <div className="font-display text-2xl font-semibold mt-1">{svc.priceFormatted}</div>
      </CardHeader>
      <CardBody className="space-y-4">
        <div className="flex items-center gap-2 text-sm">
          <Calendar size={14} className="text-text-muted" />
          <span className="text-text-muted">When:</span>
          <span className="font-medium">
            {picked ? formatSlotLong(picked) : "Pick a slot below (optional)"}
          </span>
        </div>
        <Textarea
          placeholder="Brief description of what you need (optional)"
          value={notes}
          onChange={(e) => onNotes(e.target.value)}
        />
        {error && (
          <div className="text-xs text-danger flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            {error}
          </div>
        )}
        <Button
          onClick={onBook}
          className="w-full"
          disabled={pending || isOwner}
          size="lg"
        >
          {pending ? "Sending request…" : (
            <>Request booking <ArrowRight size={14} /></>
          )}
        </Button>
        <div className="text-[11px] text-text-dim leading-relaxed">
          Funds are held in escrow on Stripe Connect. Released to the professional
          on your sign-off, refunded if they don't accept within 48 hours.
        </div>
      </CardBody>
    </Card>
  );
}

function groupByDay(slots: string[]) {
  const groups = new Map<string, string[]>();
  for (const iso of slots) {
    const d = new Date(iso);
    const key = d.toLocaleDateString(undefined, {
      weekday: "short",
      month: "short",
      day: "numeric",
    });
    const list = groups.get(key) ?? [];
    list.push(iso);
    groups.set(key, list);
  }
  return Array.from(groups.entries()).map(([day, slots]) => ({ day, slots }));
}

function formatTime(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, {
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatSlotLong(iso: string) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
