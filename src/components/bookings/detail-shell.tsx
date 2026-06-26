"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Clock,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  MessageSquare,
  FileText,
  Star,
  Calendar,
  Banknote,
  PauseCircle,
  Flag,
} from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import type { BookingDTO } from "@/server/actions/bookings";
import {
  acceptBooking,
  cancelBooking,
  startBooking,
  markDelivered,
  completeBooking,
} from "@/server/actions/bookings";
import { fundBookingEscrow } from "@/server/actions/escrow";
import { openDispute } from "@/server/actions/disputes";
import { submitReview, appealReview } from "@/server/actions/reviews";

type ReviewRow = {
  id: string;
  direction: "client-to-pro" | "pro-to-client";
  rating: number;
  body: string;
  reviewerId: string;
  subjectId: string;
  createdAt: string;
};

type DisputeRow = {
  id: string;
  raisedById: string;
  raisedRole: "client" | "professional";
  reason: string;
  evidenceUrls: string[];
  status: "open" | "investigating" | "resolved";
  resolution?: "full-refund" | "partial-refund" | "release-to-professional";
  resolutionNote: string;
  refundAmount: number;
  createdAt: string;
  resolvedAt: string;
};

type InvoiceRow = {
  id: string;
  invoiceNumber: string;
  total: number;
  subtotal: number;
  platformFee: number;
  gstAmount: number;
  pdfUrl: string;
  issuedAt: string;
};

type Data = {
  booking: BookingDTO;
  dispute: DisputeRow | null;
  reviews: ReviewRow[];
  invoice: InvoiceRow | null;
  viewerRole: "client" | "professional" | "admin";
};

const STATUS_TONE: Record<string, "primary" | "neutral" | "accent" | "warning" | "danger"> = {
  requested: "warning",
  accepted: "primary",
  "in-progress": "primary",
  delivered: "accent",
  completed: "accent",
  cancelled: "neutral",
  disputed: "danger",
};

export function BookingDetailShell({ data }: { data: Data }) {
  const { booking: b, dispute, reviews, invoice, viewerRole } = data;
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const isClient = viewerRole === "client";
  const isPro = viewerRole === "professional";

  function run(name: string, fn: () => Promise<unknown>) {
    setErr(null);
    start(async () => {
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setErr(`${name}: ${(e as Error).message}`);
      }
    });
  }

  const myReview = reviews.find((r) =>
    isClient ? r.direction === "client-to-pro" : r.direction === "pro-to-client"
  );
  const meId = isClient ? b.client?.id ?? "" : b.professional?.id ?? "";

  return (
    <PageGrid
      rightRail={
        <SidePanel
          b={b}
          dispute={dispute}
          invoice={invoice}
          viewerRole={viewerRole}
          pending={pending}
          run={run}
        />
      }
    >
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <Badge tone={STATUS_TONE[b.status] ?? "neutral"} className="capitalize">
                  {b.status}
                </Badge>
                {b.source === "proposal" && <Badge tone="info">From brief</Badge>}
                <span className="text-xs text-text-dim">Booking #{b.id.slice(-6).toUpperCase()}</span>
              </div>
              <h1 className="font-display text-2xl font-semibold">
                {b.service?.title ?? "Custom engagement"}
              </h1>
            </div>
            <div className="text-right">
              <div className="text-xs text-text-muted">Total</div>
              <div className="font-display text-2xl font-semibold">{b.priceFormatted}</div>
              <div className="text-[11px] text-text-dim">
                Platform fee: {b.platformFeeFormatted} · Payout: {b.payoutFormatted}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardBody className="space-y-4">
          <div className="flex items-center gap-6 flex-wrap text-sm">
            {b.client && (
              <Party label="Founder" name={b.client.name} avatarUrl={b.client.avatarUrl} />
            )}
            {b.professional && (
              <Party
                label="Professional"
                name={b.professional.name}
                avatarUrl={b.professional.avatarUrl}
              />
            )}
            {b.scheduledFor && (
              <div className="flex items-center gap-2 text-text-muted">
                <Calendar size={14} />
                <span>{new Date(b.scheduledFor).toLocaleString()}</span>
              </div>
            )}
          </div>
          {b.notes && (
            <div className="rounded-lg border border-border bg-bg-elevated p-3 text-sm whitespace-pre-wrap">
              {b.notes}
            </div>
          )}
        </CardBody>
      </Card>

      <LifecycleCard b={b} viewerRole={viewerRole} pending={pending} run={run} err={err} />

      {dispute && (
        <Card className="border-danger/40 bg-danger/5">
          <CardHeader>
            <h2 className="font-display text-xl font-semibold flex items-center gap-2 text-danger">
              <ShieldAlert size={18} /> Dispute
            </h2>
          </CardHeader>
          <CardBody className="space-y-3 text-sm">
            <div className="text-xs text-text-muted">
              Raised by <span className="capitalize">{dispute.raisedRole}</span> ·{" "}
              {new Date(dispute.createdAt).toLocaleString()}
            </div>
            <p className="whitespace-pre-wrap">{dispute.reason}</p>
            {dispute.evidenceUrls.length > 0 && (
              <div>
                <div className="text-xs text-text-muted mb-1">Evidence</div>
                <ul className="text-xs space-y-1">
                  {dispute.evidenceUrls.map((u, i) => (
                    <li key={i}>
                      <a href={u} className="text-primary underline" target="_blank" rel="noreferrer">
                        Document {i + 1}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Badge tone={dispute.status === "resolved" ? "accent" : "warning"} className="capitalize">
              {dispute.status}
            </Badge>
            {dispute.status === "resolved" && dispute.resolution && (
              <div className="rounded-lg border border-border bg-bg-elevated p-3 space-y-1">
                <div className="text-xs font-semibold uppercase">Resolution</div>
                <div className="capitalize">{dispute.resolution.replace(/-/g, " ")}</div>
                {dispute.refundAmount > 0 && (
                  <div className="text-xs">
                    Refund: ₹{dispute.refundAmount.toLocaleString("en-IN")}
                  </div>
                )}
                {dispute.resolutionNote && (
                  <p className="text-xs text-text-muted">{dispute.resolutionNote}</p>
                )}
              </div>
            )}
          </CardBody>
        </Card>
      )}

      {b.status === "completed" && (isClient || isPro) && (
        <ReviewCard
          bookingId={b.id}
          existingReview={myReview}
          counterpartName={
            isClient ? b.professional?.name ?? "the professional" : b.client?.name ?? "the founder"
          }
          pending={pending}
          run={run}
        />
      )}

      {reviews.length > 0 && (
        <ReviewsCard
          reviews={reviews}
          meId={meId}
          pending={pending}
          run={run}
        />
      )}
    </PageGrid>
  );
}

function Party({ label, name, avatarUrl }: { label: string; name: string; avatarUrl?: string }) {
  return (
    <div className="flex items-center gap-2">
      <Avatar name={name} src={avatarUrl} size="sm" />
      <div>
        <div className="text-[11px] uppercase tracking-wider text-text-dim">{label}</div>
        <div className="text-sm font-medium">{name}</div>
      </div>
    </div>
  );
}

function LifecycleCard({
  b,
  viewerRole,
  pending,
  run,
  err,
}: {
  b: BookingDTO;
  viewerRole: "client" | "professional" | "admin";
  pending: boolean;
  run: (name: string, fn: () => Promise<unknown>) => void;
  err: string | null;
}) {
  const isClient = viewerRole === "client";
  const isPro = viewerRole === "professional";
  const [reason, setReason] = useState("");
  const [disputeText, setDisputeText] = useState("");
  const [showDispute, setShowDispute] = useState(false);

  const steps: { key: string; label: string; done: boolean; current: boolean }[] = [
    { key: "requested", label: "Requested", done: !!b.acceptedAt || b.status !== "requested", current: b.status === "requested" },
    { key: "accepted", label: "Accepted", done: !!b.startedAt || ["in-progress", "delivered", "completed"].includes(b.status), current: b.status === "accepted" },
    { key: "in-progress", label: "In progress", done: !!b.deliveredAt || ["completed"].includes(b.status), current: b.status === "in-progress" },
    { key: "delivered", label: "Delivered", done: !!b.completedAt, current: b.status === "delivered" },
    { key: "completed", label: "Completed", done: b.status === "completed", current: b.status === "completed" },
  ];

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-xl font-semibold">Lifecycle</h2>
      </CardHeader>
      <CardBody className="space-y-5">
        <ol className="flex items-center justify-between gap-2">
          {steps.map((s, i) => (
            <li key={s.key} className="flex items-center gap-2 flex-1">
              <div
                className={cn(
                  "h-7 w-7 rounded-full border flex items-center justify-center text-xs shrink-0",
                  s.done
                    ? "bg-accent border-accent text-[#0a1f17]"
                    : s.current
                    ? "border-primary text-primary"
                    : "border-border text-text-dim"
                )}
              >
                {s.done ? <CheckCircle2 size={14} /> : i + 1}
              </div>
              <div className="flex-1 min-w-0">
                <div
                  className={cn(
                    "text-xs font-medium truncate",
                    s.done ? "text-text" : s.current ? "text-primary" : "text-text-dim"
                  )}
                >
                  {s.label}
                </div>
              </div>
              {i < steps.length - 1 && (
                <div className="h-px flex-1 bg-border" />
              )}
            </li>
          ))}
        </ol>

        {b.status === "requested" && b.autoCancelAt && (
          <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs text-warning flex items-start gap-2">
            <Clock size={14} className="shrink-0 mt-0.5" />
            Auto-cancels at {new Date(b.autoCancelAt).toLocaleString()} unless accepted.
          </div>
        )}

        {err && (
          <div className="text-xs text-danger flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            {err}
          </div>
        )}

        <div className="flex items-center gap-2 flex-wrap">
          {isPro && b.status === "requested" && (
            <>
              <Button onClick={() => run("Accept", () => acceptBooking(b.id))} disabled={pending}>
                Accept booking
              </Button>
              <Button
                variant="outline"
                onClick={() => run("Decline", () => cancelBooking({ id: b.id, reason: "Declined" }))}
                disabled={pending}
              >
                Decline
              </Button>
            </>
          )}
          {isClient && b.escrowState === "unfunded" && ["requested", "accepted"].includes(b.status) && (
            <Button
              onClick={() =>
                run("Fund", async () => {
                  const { url } = await fundBookingEscrow({ bookingId: b.id });
                  window.location.href = url;
                })
              }
              disabled={pending}
            >
              <Banknote size={14} /> Fund booking ({b.priceFormatted})
            </Button>
          )}
          {isPro && b.status === "accepted" && (
            <Button
              onClick={() => run("Start", () => startBooking(b.id))}
              disabled={pending || b.escrowState !== "held"}
              title={b.escrowState !== "held" ? "Waiting on the founder to fund the booking." : undefined}
            >
              Start work
            </Button>
          )}
          {isPro && ["accepted", "in-progress"].includes(b.status) && (
            <Button
              variant="accent"
              onClick={() => run("Deliver", () => markDelivered(b.id))}
              disabled={pending}
            >
              Mark delivered
            </Button>
          )}
          {isClient && b.status === "delivered" && (
            <Button
              variant="accent"
              onClick={() => run("Complete", () => completeBooking(b.id))}
              disabled={pending}
            >
              <Banknote size={14} /> Release funds & complete
            </Button>
          )}
          {(isClient || isPro) && ["requested", "accepted"].includes(b.status) && (
            <Button
              variant="ghost"
              onClick={() => run("Cancel", () => cancelBooking({ id: b.id, reason }))}
              disabled={pending}
            >
              <PauseCircle size={14} /> Cancel
            </Button>
          )}
          {(isClient || isPro) &&
            ["accepted", "in-progress", "delivered"].includes(b.status) &&
            !showDispute && (
              <Button
                variant="ghost"
                onClick={() => setShowDispute(true)}
                disabled={pending}
                className="ml-auto"
              >
                <ShieldAlert size={14} className="text-danger" /> Open dispute
              </Button>
            )}
        </div>

        {showDispute && (
          <div className="rounded-lg border border-danger/30 bg-danger/5 p-4 space-y-2">
            <div className="text-sm font-medium text-danger">Open dispute</div>
            <Textarea
              rows={4}
              placeholder="Describe what went wrong. Funds remain held until an admin resolves."
              value={disputeText}
              onChange={(e) => setDisputeText(e.target.value)}
            />
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowDispute(false)}>Nevermind</Button>
              <Button
                variant="danger"
                onClick={() =>
                  run("Dispute", async () => {
                    await openDispute({ bookingId: b.id, reason: disputeText });
                    setShowDispute(false);
                  })
                }
                disabled={pending || disputeText.length < 10}
              >
                Submit dispute
              </Button>
            </div>
          </div>
        )}

        {(isClient || isPro) && ["requested", "accepted"].includes(b.status) && (
          <details className="text-xs text-text-muted">
            <summary className="cursor-pointer">Add a cancellation reason (optional)</summary>
            <Textarea
              rows={2}
              className="mt-2"
              placeholder="Reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </details>
        )}
      </CardBody>
    </Card>
  );
}

function SidePanel({
  b,
  dispute,
  invoice,
  viewerRole,
  pending,
  run,
}: {
  b: BookingDTO;
  dispute: DisputeRow | null;
  invoice: InvoiceRow | null;
  viewerRole: "client" | "professional" | "admin";
  pending: boolean;
  run: (name: string, fn: () => Promise<unknown>) => void;
}) {
  void dispute; void viewerRole; void pending; void run;
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <h3 className="text-sm uppercase tracking-wider text-text-muted">Escrow</h3>
        </CardHeader>
        <CardBody className="space-y-2 text-sm">
          <div className="flex items-center justify-between">
            <span className="text-text-muted">State</span>
            <Badge
              tone={
                b.escrowState === "released"
                  ? "accent"
                  : b.escrowState === "refunded" || b.escrowState === "partial-refunded"
                  ? "warning"
                  : b.escrowState === "held"
                  ? "primary"
                  : "neutral"
              }
              className="capitalize"
            >
              {b.escrowState.replace("-", " ")}
            </Badge>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-text-muted">Booking</span>
            <span>{b.priceFormatted}</span>
          </div>
          <div className="flex items-center justify-between text-xs text-text-muted">
            <span>Platform fee</span>
            <span>-{b.platformFeeFormatted}</span>
          </div>
          <div className="flex items-center justify-between font-medium">
            <span>Payout to pro</span>
            <span className="text-accent">{b.payoutFormatted}</span>
          </div>
          <p className="text-[11px] text-text-dim pt-2 border-t border-border">
            Funds never sit on Dwindle. Stripe Connect destination charges route directly.
          </p>
        </CardBody>
      </Card>

      {b.conversationId && (
        <Card>
          <CardBody>
            <Link
              href={`/messages?c=${b.conversationId}`}
              className="flex items-center gap-2 text-sm hover:text-primary transition"
            >
              <MessageSquare size={16} />
              Open booking conversation
            </Link>
          </CardBody>
        </Card>
      )}

      {invoice && (
        <Card>
          <CardHeader>
            <h3 className="text-sm uppercase tracking-wider text-text-muted">Invoice</h3>
          </CardHeader>
          <CardBody className="space-y-2 text-sm">
            <div className="text-xs font-mono">{invoice.invoiceNumber}</div>
            <div className="flex items-center justify-between text-text-muted">
              <span>Subtotal</span>
              <span>₹{invoice.subtotal.toLocaleString("en-IN")}</span>
            </div>
            <div className="flex items-center justify-between text-text-muted">
              <span>GST</span>
              <span>₹{invoice.gstAmount.toLocaleString("en-IN")}</span>
            </div>
            <div className="flex items-center justify-between font-medium">
              <span>Total</span>
              <span>₹{invoice.total.toLocaleString("en-IN")}</span>
            </div>
            <a
              href={`/api/invoices/${invoice.id}`}
              target="_blank"
              rel="noreferrer"
              className="mt-2 inline-flex items-center gap-2 text-sm text-primary hover:text-primary-hover"
            >
              <FileText size={14} /> Download PDF
            </a>
          </CardBody>
        </Card>
      )}
    </div>
  );
}

function ReviewCard({
  bookingId,
  existingReview,
  counterpartName,
  pending,
  run,
}: {
  bookingId: string;
  existingReview: ReviewRow | undefined;
  counterpartName: string;
  pending: boolean;
  run: (name: string, fn: () => Promise<unknown>) => void;
}) {
  const [rating, setRating] = useState(existingReview?.rating ?? 5);
  const [body, setBody] = useState(existingReview?.body ?? "");

  if (existingReview) {
    return (
      <Card>
        <CardHeader>
          <h2 className="font-display text-xl font-semibold">Your review</h2>
        </CardHeader>
        <CardBody className="space-y-2 text-sm">
          <div className="flex items-center gap-1">
            {Array.from({ length: 5 }).map((_, i) => (
              <Star
                key={i}
                size={16}
                className={cn(i < existingReview.rating ? "text-amber-400 fill-amber-400" : "text-border")}
              />
            ))}
          </div>
          <p className="text-text-muted whitespace-pre-wrap">{existingReview.body || "—"}</p>
        </CardBody>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-xl font-semibold">Rate {counterpartName}</h2>
      </CardHeader>
      <CardBody className="space-y-3">
        <div className="flex items-center gap-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <button key={i} type="button" onClick={() => setRating(i + 1)}>
              <Star
                size={22}
                className={cn(
                  i < rating ? "text-amber-400 fill-amber-400" : "text-border",
                  "transition"
                )}
              />
            </button>
          ))}
        </div>
        <Textarea
          rows={3}
          placeholder="Optional — what stood out?"
          value={body}
          onChange={(e) => setBody(e.target.value)}
        />
        <Button
          onClick={() => run("Review", () => submitReview({ bookingId, rating, body }))}
          disabled={pending}
        >
          Submit review
        </Button>
      </CardBody>
    </Card>
  );
}

function ReviewsCard({
  reviews,
  meId,
  pending,
  run,
}: {
  reviews: ReviewRow[];
  meId: string;
  pending: boolean;
  run: (name: string, fn: () => Promise<unknown>) => void;
}) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-xl font-semibold">All reviews</h2>
      </CardHeader>
      <CardBody className="space-y-3">
        {reviews.map((r) => (
          <ReviewLine key={r.id} r={r} meId={meId} pending={pending} run={run} />
        ))}
      </CardBody>
    </Card>
  );
}

function ReviewLine({
  r,
  meId,
  pending,
  run,
}: {
  r: ReviewRow;
  meId: string;
  pending: boolean;
  run: (name: string, fn: () => Promise<unknown>) => void;
}) {
  const [showAppeal, setShowAppeal] = useState(false);
  const [note, setNote] = useState("");
  const isAboutMe = r.subjectId === meId && meId !== "";

  return (
    <div className="border-b border-border pb-3 last:border-b-0 last:pb-0">
      <div className="flex items-center gap-2">
        <Badge tone="neutral" className="text-[10px] capitalize">
          {r.direction === "client-to-pro" ? "Client → Pro" : "Pro → Client"}
        </Badge>
        <div className="flex items-center gap-0.5">
          {Array.from({ length: 5 }).map((_, i) => (
            <Star
              key={i}
              size={12}
              className={cn(i < r.rating ? "text-amber-400 fill-amber-400" : "text-border")}
            />
          ))}
        </div>
        <span className="text-xs text-text-dim ml-auto">
          {new Date(r.createdAt).toLocaleDateString()}
        </span>
        {isAboutMe && !showAppeal && (
          <button
            type="button"
            onClick={() => setShowAppeal(true)}
            className="text-[11px] text-text-dim hover:text-warning flex items-center gap-1"
          >
            <Flag size={11} /> Appeal
          </button>
        )}
      </div>
      {r.body && <p className="text-sm text-text-muted mt-1">{r.body}</p>}
      {showAppeal && (
        <div className="mt-2 rounded-lg border border-warning/40 bg-warning/5 p-3 space-y-2">
          <div className="text-xs text-warning font-medium">Appeal this review</div>
          <Textarea
            rows={3}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Why does this review need admin review? Reviews can be removed but never deleted."
          />
          <div className="flex items-center justify-end gap-2">
            <Button variant="ghost" size="sm" onClick={() => setShowAppeal(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              onClick={() =>
                run("Appeal", async () => {
                  await appealReview({ reviewId: r.id, note });
                  setShowAppeal(false);
                })
              }
              disabled={pending || note.length < 10}
            >
              Submit appeal
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
