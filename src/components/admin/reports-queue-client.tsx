"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  adminResolveReport,
  adminSetShadowBan,
} from "@/server/actions/reports";

type Report = {
  id: string;
  targetType: string;
  targetId: string;
  targetUser: { id: string; name: string; email: string; shadowBanned: boolean } | null;
  reporter: { id: string; name: string; email: string } | null;
  reason: string;
  category: string;
  status: string;
  createdAt: string;
};

const STATUS_TABS = [
  { value: "open", label: "Open" },
  { value: "actioned", label: "Actioned" },
  { value: "dismissed", label: "Dismissed" },
] as const;

export function ReportsQueueClient({
  initial,
  status,
}: {
  initial: { items: Report[]; total: number };
  status: string;
}) {
  return (
    <div className="space-y-4">
      <div className="flex gap-1">
        {STATUS_TABS.map((t) => (
          <Link
            key={t.value}
            href={`/admin/reports?status=${t.value}`}
            className={
              "px-3 h-8 inline-flex items-center rounded-md text-xs font-mono uppercase " +
              (status === t.value
                ? "bg-primary text-white"
                : "bg-surface-2 text-text-muted hover:text-text")
            }
          >
            {t.label}
          </Link>
        ))}
      </div>
      <div className="text-xs text-text-muted">
        {initial.total} {status} report{initial.total === 1 ? "" : "s"}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        {initial.items.length === 0 && (
          <Card>
            <CardBody className="text-sm text-text-muted">Nothing here.</CardBody>
          </Card>
        )}
        {initial.items.map((r) => (
          <ReportCard key={r.id} report={r} />
        ))}
      </div>
    </div>
  );
}

function ReportCard({ report }: { report: Report }) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [shadowBan, setShadowBan] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const resolve = (decision: "dismiss" | "action") =>
    start(async () => {
      setError(null);
      try {
        await adminResolveReport({
          reportId: report.id,
          decision,
          note: note || undefined,
          alsoShadowBan: decision === "action" && shadowBan,
        });
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed");
      }
    });

  const toggleBan = (banned: boolean) => {
    if (!report.targetUser) return;
    start(async () => {
      setError(null);
      try {
        await adminSetShadowBan({ userId: report.targetUser!.id, banned });
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed");
      }
    });
  };

  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-2 text-sm">
            <Badge tone="warning">{report.targetType}</Badge>
            <Badge tone="neutral">{report.category}</Badge>
          </div>
          <div className="text-xs text-text-dim mt-1">
            {new Date(report.createdAt).toLocaleString()}
          </div>
        </div>
        {report.targetUser?.shadowBanned && <Badge tone="danger">Shadow-banned</Badge>}
      </CardHeader>
      <CardBody className="space-y-3 text-sm">
        <div>
          <div className="text-xs text-text-dim">Reporter</div>
          <div>
            {report.reporter?.name ?? "?"}{" "}
            <span className="text-text-muted text-xs">({report.reporter?.email})</span>
          </div>
        </div>
        {report.targetUser && (
          <div>
            <div className="text-xs text-text-dim">Reported user</div>
            <div>
              {report.targetUser.name}{" "}
              <span className="text-text-muted text-xs">({report.targetUser.email})</span>
            </div>
          </div>
        )}
        <div>
          <div className="text-xs text-text-dim">Target ID</div>
          <code className="text-xs text-text-muted">{report.targetId}</code>
        </div>
        <div>
          <div className="text-xs text-text-dim">Reason</div>
          <p className="text-text">{report.reason}</p>
        </div>

        {report.status === "open" && (
          <div className="pt-2 space-y-2 border-t border-border">
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Resolver note (optional)"
              className="min-h-16 w-full rounded-lg border border-border bg-bg-elevated px-3 py-2 text-sm placeholder:text-text-dim"
            />
            {report.targetUser && (
              <label className="flex items-center gap-2 text-xs text-text-muted">
                <input
                  type="checkbox"
                  checked={shadowBan}
                  onChange={(e) => setShadowBan(e.target.checked)}
                />
                Also shadow-ban {report.targetUser.name}
              </label>
            )}
            {error && <div className="text-xs text-danger">{error}</div>}
            <div className="flex gap-2">
              <Button variant="danger" size="sm" onClick={() => resolve("action")} disabled={pending}>
                Action
              </Button>
              <Button variant="outline" size="sm" onClick={() => resolve("dismiss")} disabled={pending}>
                Dismiss
              </Button>
              {report.targetUser && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => toggleBan(!report.targetUser!.shadowBanned)}
                  disabled={pending}
                >
                  {report.targetUser.shadowBanned ? "Lift shadow-ban" : "Shadow-ban only"}
                </Button>
              )}
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
