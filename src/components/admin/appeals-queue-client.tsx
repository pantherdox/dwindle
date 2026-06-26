"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Star, MessageCircleWarning, AlertTriangle, CheckCircle2, Trash2 } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import { adminResolveAppeal } from "@/server/actions/reviews";

type Appeal = {
  id: string;
  rating: number;
  body: string;
  direction: "client-to-pro" | "pro-to-client";
  reviewer: { id: string; name: string; avatarUrl?: string } | null;
  subject: { id: string; name: string; avatarUrl?: string } | null;
  bookingId: string | null;
  serviceTitle: string;
  appealNote: string;
  appealedAgo: string;
  createdAt: string;
};

export function AppealsQueueClient({
  initial,
  status,
}: {
  initial: Appeal[];
  status: "pending" | "resolved";
}) {
  const router = useRouter();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-xl font-semibold flex items-center gap-2">
          <MessageCircleWarning size={18} /> Review appeals
        </h2>
        <div className="inline-flex rounded-lg border border-border bg-surface p-1">
          {(["pending", "resolved"] as const).map((s) => (
            <button
              key={s}
              onClick={() => router.push(`/admin/appeals?status=${s}`)}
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
        <Card className="p-10 text-center text-text-muted">
          No {status} appeals.
        </Card>
      ) : (
        <ul className="space-y-3">
          {initial.map((a) => (
            <AppealRow key={a.id} a={a} resolved={status === "resolved"} />
          ))}
        </ul>
      )}
    </div>
  );
}

function AppealRow({ a, resolved }: { a: Appeal; resolved: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [note, setNote] = useState("");

  function decide(outcome: "uphold-review" | "remove-review") {
    setErr(null);
    start(async () => {
      try {
        await adminResolveAppeal({ reviewId: a.id, outcome, note });
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-start justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            {a.subject && (
              <Avatar name={a.subject.name} src={a.subject.avatarUrl} size="sm" />
            )}
            <div>
              <div className="text-sm font-medium">
                {a.subject?.name ?? "Subject"} appealed
              </div>
              <div className="text-xs text-text-dim">{a.appealedAgo}</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Badge tone="outline" className="text-[10px] capitalize">
              {a.direction === "client-to-pro" ? "Client → Pro" : "Pro → Client"}
            </Badge>
            <div className="flex items-center gap-0.5">
              {Array.from({ length: 5 }).map((_, i) => (
                <Star
                  key={i}
                  size={12}
                  className={cn(i < a.rating ? "text-amber-400 fill-amber-400" : "text-border")}
                />
              ))}
            </div>
          </div>
        </div>
      </CardHeader>
      <CardBody className="space-y-3 text-sm">
        <div className="rounded-lg border border-border bg-bg-elevated p-3">
          <div className="text-xs text-text-dim mb-1">
            Review by {a.reviewer?.name ?? "Reviewer"} {a.serviceTitle && `· ${a.serviceTitle}`}
          </div>
          <p className="whitespace-pre-wrap text-text-muted">{a.body || "—"}</p>
        </div>
        <div>
          <div className="text-xs text-text-dim mb-1">Appeal note from {a.subject?.name ?? "subject"}</div>
          <p className="whitespace-pre-wrap">{a.appealNote || "—"}</p>
        </div>
        {a.bookingId && (
          <Link
            href={`/bookings/${a.bookingId}`}
            className="text-xs text-primary hover:text-primary-hover"
          >
            View booking →
          </Link>
        )}
        {!resolved && (
          <>
            <Textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Decision note (audit log)"
            />
            {err && (
              <div className="text-xs text-danger flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
              </div>
            )}
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={() => decide("uphold-review")}
                disabled={pending}
              >
                <CheckCircle2 size={14} /> Uphold review
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => decide("remove-review")}
                disabled={pending}
              >
                <Trash2 size={14} /> Remove from profile
              </Button>
            </div>
          </>
        )}
      </CardBody>
    </Card>
  );
}
