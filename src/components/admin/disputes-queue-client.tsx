"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldAlert, Banknote, RefreshCw, ScaleIcon, AlertTriangle, MessageSquare } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import {
  adminResolveDispute,
  adminMarkInvestigating,
} from "@/server/actions/disputes";
import { joinBookingConversationAsSupport } from "@/server/actions/bookings";

type Dispute = {
  id: string;
  reason: string;
  status: "open" | "investigating" | "resolved";
  raisedRole: "client" | "professional";
  evidenceUrls: string[];
  createdAgo: string;
  booking: {
    id: string;
    status?: string;
    priceAmount: number;
    currency: string;
    client: { id: string; name: string } | null;
    professional: { id: string; name: string } | null;
    service: { id: string; title: string } | null;
  } | null;
};

export function DisputesQueueClient({
  initial,
  status,
}: {
  initial: Dispute[];
  status: "open" | "investigating" | "resolved";
}) {
  const router = useRouter();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold flex items-center gap-2">
          <ShieldAlert size={18} /> Disputes
        </h2>
        <div className="inline-flex rounded-lg border border-border bg-surface p-1">
          {(["open", "investigating", "resolved"] as const).map((s) => (
            <button
              key={s}
              onClick={() => router.push(`/admin/disputes?status=${s}`)}
              className={cn(
                "px-3 h-8 text-xs rounded-md capitalize transition",
                status === s ? "bg-bg-elevated text-text" : "text-text-muted hover:text-text"
              )}
            >
              {s}
            </button>
          ))}
        </div>
      </div>
      {initial.length === 0 ? (
        <Card className="p-10 text-center text-text-muted">No {status} disputes.</Card>
      ) : (
        <ul className="space-y-3">
          {initial.map((d) => (
            <DisputeRow key={d.id} d={d} />
          ))}
        </ul>
      )}
    </div>
  );
}

function DisputeRow({ d }: { d: Dispute }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [showResolve, setShowResolve] = useState(false);
  const [resolution, setResolution] = useState<
    "full-refund" | "partial-refund" | "release-to-professional"
  >("full-refund");
  const [refund, setRefund] = useState<number>(0);
  const [note, setNote] = useState("");

  function action(label: string, fn: () => Promise<unknown>) {
    setErr(null);
    start(async () => {
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setErr(`${label}: ${(e as Error).message}`);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div>
            <div className="text-xs text-text-muted">
              Raised by <span className="capitalize">{d.raisedRole}</span> · {d.createdAgo}
            </div>
            {d.booking && (
              <Link
                href={`/bookings/${d.booking.id}`}
                className="font-display text-lg font-semibold hover:text-primary"
              >
                {d.booking.service?.title ?? "Custom engagement"}
              </Link>
            )}
            <div className="text-xs text-text-dim mt-1">
              {d.booking?.client?.name} ↔ {d.booking?.professional?.name}
            </div>
          </div>
          <div className="text-right">
            <Badge tone={d.status === "open" ? "warning" : d.status === "resolved" ? "accent" : "primary"} className="capitalize">
              {d.status}
            </Badge>
            {d.booking && (
              <div className="text-sm font-semibold mt-1">
                {d.booking.currency === "USD" ? "$" : "₹"}
                {d.booking.priceAmount.toLocaleString("en-IN")}
              </div>
            )}
          </div>
        </div>
      </CardHeader>
      <CardBody className="space-y-3 text-sm">
        <p className="whitespace-pre-wrap">{d.reason}</p>
        {d.evidenceUrls.length > 0 && (
          <ul className="text-xs space-y-1">
            {d.evidenceUrls.map((u, i) => (
              <li key={i}>
                <a
                  href={u}
                  className="text-primary underline"
                  target="_blank"
                  rel="noreferrer"
                >
                  Evidence #{i + 1}
                </a>
              </li>
            ))}
          </ul>
        )}
        {err && (
          <div className="text-xs text-danger flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
          </div>
        )}
        {d.status !== "resolved" && (
          <div className="flex items-center gap-2 flex-wrap">
            {d.status !== "investigating" && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() => action("Investigate", () => adminMarkInvestigating(d.id))}
                disabled={pending}
              >
                <ScaleIcon size={14} /> Mark investigating
              </Button>
            )}
            {d.booking && (
              <Button
                variant="outline"
                size="sm"
                onClick={() =>
                  action("Join", async () => {
                    const { conversationId } = await joinBookingConversationAsSupport(
                      d.booking!.id
                    );
                    router.push(`/messages?c=${conversationId}`);
                  })
                }
                disabled={pending}
              >
                <MessageSquare size={14} /> Join as Dwindle support
              </Button>
            )}
            <Button
              size="sm"
              onClick={() => setShowResolve((s) => !s)}
              disabled={pending}
            >
              Resolve
            </Button>
          </div>
        )}
        {showResolve && (
          <div className="rounded-lg border border-border bg-bg-elevated p-3 space-y-3">
            <div className="flex items-center gap-2 flex-wrap">
              <ResolutionPill
                current={resolution}
                value="full-refund"
                onSet={setResolution}
                icon={<RefreshCw size={12} />}
                label="Full refund to founder"
              />
              <ResolutionPill
                current={resolution}
                value="partial-refund"
                onSet={setResolution}
                icon={<Banknote size={12} />}
                label="Partial refund"
              />
              <ResolutionPill
                current={resolution}
                value="release-to-professional"
                onSet={setResolution}
                icon={<Banknote size={12} />}
                label="Release to professional"
              />
            </div>
            {resolution === "partial-refund" && (
              <label className="block">
                <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Refund amount</div>
                <Input
                  type="number"
                  value={refund || ""}
                  onChange={(e) => setRefund(Number(e.target.value))}
                  placeholder="amount in INR"
                />
              </label>
            )}
            <Textarea
              rows={3}
              placeholder="Decision note (audit log)"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex items-center justify-end gap-2">
              <Button variant="ghost" onClick={() => setShowResolve(false)}>Cancel</Button>
              <Button
                onClick={() =>
                  action("Resolve", () =>
                    adminResolveDispute({
                      disputeId: d.id,
                      resolution,
                      refundAmount: resolution === "partial-refund" ? refund : undefined,
                      note,
                    })
                  )
                }
                disabled={pending}
              >
                Confirm decision
              </Button>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function ResolutionPill({
  current,
  value,
  onSet,
  icon,
  label,
}: {
  current: "full-refund" | "partial-refund" | "release-to-professional";
  value: "full-refund" | "partial-refund" | "release-to-professional";
  onSet: (v: typeof value) => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={() => onSet(value)}
      className={cn(
        "inline-flex items-center gap-1.5 h-8 px-3 rounded-md text-xs border transition",
        current === value
          ? "border-primary bg-primary-soft text-primary"
          : "border-border text-text-muted hover:text-text"
      )}
    >
      {icon} {label}
    </button>
  );
}
