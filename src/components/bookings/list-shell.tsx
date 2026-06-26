"use client";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Clock, ArrowRight } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import type { BookingDTO } from "@/server/actions/bookings";

const STATUSES = ["all", "requested", "accepted", "in-progress", "delivered", "completed", "cancelled", "disputed"] as const;

const STATUS_TONE: Record<string, "primary" | "neutral" | "accent" | "warning" | "danger"> = {
  requested: "warning",
  accepted: "primary",
  "in-progress": "primary",
  delivered: "accent",
  completed: "accent",
  cancelled: "neutral",
  disputed: "danger",
};

export function BookingsListShell({
  bookings,
  initialRole,
  initialStatus,
}: {
  bookings: BookingDTO[];
  initialRole: "all" | "client" | "professional";
  initialStatus: (typeof STATUSES)[number] | "all";
}) {
  const router = useRouter();

  function setFilter(role: typeof initialRole, status: typeof initialStatus) {
    const sp = new URLSearchParams();
    if (role !== "all") sp.set("role", role);
    if (status !== "all") sp.set("status", status);
    router.push(`/bookings?${sp.toString()}`);
  }

  return (
    <PageGrid>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-3xl font-semibold">Bookings</h1>
          <p className="text-sm text-text-muted mt-1">
            Track engagements from request to payout.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/services"
            className="text-sm text-primary hover:text-primary-hover"
          >
            Browse marketplace →
          </Link>
        </div>
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="inline-flex rounded-lg border border-border bg-surface p-1">
          {(["all", "client", "professional"] as const).map((r) => (
            <button
              key={r}
              onClick={() => setFilter(r, initialStatus)}
              className={cn(
                "px-3 h-8 text-xs rounded-md capitalize transition",
                initialRole === r
                  ? "bg-bg-elevated text-text"
                  : "text-text-muted hover:text-text"
              )}
            >
              {r === "all" ? "All" : r === "client" ? "As client" : "As professional"}
            </button>
          ))}
        </div>
        <div className="inline-flex rounded-lg border border-border bg-surface p-1 overflow-x-auto">
          {STATUSES.map((s) => (
            <button
              key={s}
              onClick={() => setFilter(initialRole, s)}
              className={cn(
                "px-3 h-8 text-xs rounded-md capitalize transition whitespace-nowrap",
                initialStatus === s
                  ? "bg-bg-elevated text-text"
                  : "text-text-muted hover:text-text"
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {bookings.length === 0 ? (
        <Card className="p-10 text-center text-text-muted">
          No bookings match this filter yet.
        </Card>
      ) : (
        <div className="space-y-3">
          {bookings.map((b) => (
            <BookingRow key={b.id} b={b} />
          ))}
        </div>
      )}
    </PageGrid>
  );
}

function BookingRow({ b }: { b: BookingDTO }) {
  const counterpart = b.client ?? b.professional;
  return (
    <Link href={`/bookings/${b.id}`}>
      <Card className="p-4 hover:border-border-strong transition flex items-center gap-4">
        {counterpart && (
          <Avatar name={counterpart.name} src={counterpart.avatarUrl} size="md" />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-medium truncate">
              {b.service?.title ?? "Custom engagement"}
            </span>
            <Badge tone={STATUS_TONE[b.status] ?? "neutral"} className="capitalize">
              {b.status}
            </Badge>
            {b.source === "proposal" && (
              <Badge tone="info" className="text-[10px]">brief</Badge>
            )}
          </div>
          <div className="text-xs text-text-muted mt-0.5 flex items-center gap-2">
            <span>{b.client?.name ?? b.professional?.name}</span>
            {b.scheduledFor && (
              <span className="flex items-center gap-1">
                · <Clock size={11} /> {new Date(b.scheduledFor).toLocaleString()}
              </span>
            )}
          </div>
        </div>
        <div className="text-right">
          <div className="text-sm font-semibold">{b.priceFormatted}</div>
          <div className="text-[11px] text-text-dim">
            Escrow: {b.escrowState.replace("-", " ")}
          </div>
        </div>
        <ArrowRight size={16} className="text-text-dim" />
      </Card>
    </Link>
  );
}
