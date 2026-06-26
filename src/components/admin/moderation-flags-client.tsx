"use client";
import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { adminResolveModerationFlag } from "@/server/actions/moderation";

type Flag = {
  id: string;
  targetType: string;
  targetId: string;
  targetAuthor: { id: string; name: string; email: string } | null;
  provider: string;
  categories: string[];
  score: number;
  status: string;
  snapshot: string;
  createdAt: string;
};

const STATUS_TABS = [
  { value: "open", label: "Open" },
  { value: "actioned", label: "Actioned" },
  { value: "dismissed", label: "Dismissed" },
] as const;

export function ModerationFlagsClient({
  initial,
  status,
}: {
  initial: { items: Flag[]; total: number };
  status: string;
}) {
  return (
    <div className="space-y-4">
      <div className="flex gap-1">
        {STATUS_TABS.map((t) => (
          <Link
            key={t.value}
            href={`/admin/moderation?status=${t.value}`}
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
        {initial.total} {status} flag{initial.total === 1 ? "" : "s"}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        {initial.items.length === 0 && (
          <Card>
            <CardBody className="text-sm text-text-muted">No flags.</CardBody>
          </Card>
        )}
        {initial.items.map((f) => (
          <FlagCard key={f.id} flag={f} />
        ))}
      </div>
    </div>
  );
}

function FlagCard({ flag }: { flag: Flag }) {
  const router = useRouter();
  const [pending, start] = useTransition();

  const resolve = (decision: "dismiss" | "action") =>
    start(async () => {
      try {
        await adminResolveModerationFlag({ flagId: flag.id, decision });
        router.refresh();
      } catch {
        // ignore
      }
    });

  return (
    <Card>
      <CardHeader className="flex items-start justify-between">
        <div>
          <div className="flex items-center gap-2 text-sm">
            <Badge tone="warning">{flag.targetType}</Badge>
            <Badge tone="neutral">{flag.provider}</Badge>
            <Badge tone="danger">score {flag.score.toFixed(2)}</Badge>
          </div>
          <div className="text-xs text-text-dim mt-1">
            {new Date(flag.createdAt).toLocaleString()}
          </div>
        </div>
      </CardHeader>
      <CardBody className="space-y-3 text-sm">
        <div className="flex flex-wrap gap-1">
          {flag.categories.map((c) => (
            <Badge key={c} tone="danger">
              {c}
            </Badge>
          ))}
        </div>
        {flag.targetAuthor && (
          <div className="text-xs">
            <span className="text-text-dim">Author</span>{" "}
            <span>
              {flag.targetAuthor.name}{" "}
              <span className="text-text-muted">({flag.targetAuthor.email})</span>
            </span>
          </div>
        )}
        {flag.snapshot && (
          <blockquote className="border-l-2 border-border pl-3 text-xs text-text-muted whitespace-pre-wrap">
            {flag.snapshot}
          </blockquote>
        )}
        {flag.status === "open" && (
          <div className="flex gap-2">
            <Button variant="danger" size="sm" onClick={() => resolve("action")} disabled={pending}>
              Action
            </Button>
            <Button variant="outline" size="sm" onClick={() => resolve("dismiss")} disabled={pending}>
              Dismiss
            </Button>
          </div>
        )}
      </CardBody>
    </Card>
  );
}
