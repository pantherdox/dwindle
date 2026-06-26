"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  adminApproveVerification,
  adminRejectVerification,
} from "@/server/actions/verification";

type Item = {
  id: string;
  name: string;
  email: string;
  role: string;
  verification: {
    status: string;
    submittedAt: string | null;
    rejectionReason: string | null;
    docs: { type: string; url: string; uploadedAt: string | null }[];
    fields: Record<string, string>;
    autoCheck: {
      provider: string | null;
      status: string | null;
      ref: string | null;
    };
  };
};

const ROLE_TABS = [
  { value: undefined, label: "All" },
  { value: "founder", label: "Founders" },
  { value: "investor", label: "Investors" },
  { value: "lawyer", label: "Lawyers" },
  { value: "ca", label: "CAs" },
] as const;

const STATUS_TABS = [
  { value: "pending", label: "Pending" },
  { value: "verified", label: "Verified" },
  { value: "rejected", label: "Rejected" },
] as const;

export function VerificationQueueClient({
  initial,
  filter,
}: {
  initial: { items: Item[]; total: number };
  filter: { role?: string; status: string };
}) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex gap-1">
          {STATUS_TABS.map((t) => (
            <TabLink
              key={t.value}
              href={`/admin/verification?status=${t.value}${
                filter.role ? `&role=${filter.role}` : ""
              }`}
              active={filter.status === t.value}
              label={t.label}
            />
          ))}
        </div>
        <div className="flex gap-1">
          {ROLE_TABS.map((t) => (
            <TabLink
              key={t.label}
              href={`/admin/verification?status=${filter.status}${
                t.value ? `&role=${t.value}` : ""
              }`}
              active={filter.role === t.value}
              label={t.label}
            />
          ))}
        </div>
      </div>
      <div className="text-xs text-text-muted">
        {initial.total} {filter.status} submission{initial.total === 1 ? "" : "s"}
      </div>
      <div className="grid lg:grid-cols-2 gap-4">
        {initial.items.length === 0 && (
          <Card>
            <CardBody className="text-sm text-text-muted">Nothing here yet.</CardBody>
          </Card>
        )}
        {initial.items.map((it) => (
          <SubmissionCard key={it.id} item={it} />
        ))}
      </div>
    </div>
  );
}

function TabLink({
  href,
  active,
  label,
}: {
  href: string;
  active?: boolean;
  label: string;
}) {
  return (
    <Link
      href={href}
      className={
        "px-3 h-8 inline-flex items-center rounded-md text-xs font-mono uppercase " +
        (active ? "bg-primary text-white" : "bg-surface-2 text-text-muted hover:text-text")
      }
    >
      {label}
    </Link>
  );
}

function SubmissionCard({ item }: { item: Item }) {
  const router = useRouter();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const approve = () =>
    start(async () => {
      setError(null);
      try {
        await adminApproveVerification({ userId: item.id });
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed");
      }
    });

  const reject = () => {
    if (!reason.trim()) {
      setError("Provide a rejection reason.");
      return;
    }
    start(async () => {
      setError(null);
      try {
        await adminRejectVerification({ userId: item.id, reason: reason.trim() });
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
          <div className="font-medium truncate">{item.name}</div>
          <div className="text-xs text-text-muted truncate">{item.email}</div>
        </div>
        <div className="flex flex-col items-end gap-1">
          <Badge tone="primary">{item.role}</Badge>
          {item.verification.autoCheck.provider && (
            <Badge
              tone={
                item.verification.autoCheck.status === "passed"
                  ? "accent"
                  : item.verification.autoCheck.status === "failed"
                  ? "danger"
                  : "warning"
              }
            >
              {item.verification.autoCheck.provider}: {item.verification.autoCheck.status}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardBody className="space-y-4">
        {Object.keys(item.verification.fields).length > 0 && (
          <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
            {Object.entries(item.verification.fields).map(([k, v]) => (
              <FieldRow key={k} k={k} v={v} />
            ))}
          </div>
        )}
        {item.verification.docs.length > 0 && (
          <div className="space-y-1">
            <div className="text-xs font-medium text-text-muted">Documents</div>
            {item.verification.docs.map((d) => (
              <a
                key={d.url}
                href={d.url}
                target="_blank"
                rel="noreferrer"
                className="block text-xs text-accent underline truncate"
              >
                {d.type}: {d.url}
              </a>
            ))}
          </div>
        )}
        {item.verification.status === "rejected" && item.verification.rejectionReason && (
          <div className="text-xs text-danger">
            Previously rejected: {item.verification.rejectionReason}
          </div>
        )}
        {item.verification.status === "pending" && (
          <div className="space-y-2">
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Rejection reason (only needed to reject)"
              className="min-h-16 w-full rounded-lg border border-border bg-bg-elevated px-3 py-2 text-sm placeholder:text-text-dim"
            />
            {error && <div className="text-xs text-danger">{error}</div>}
            <div className="flex gap-2">
              <Button variant="accent" size="sm" onClick={approve} disabled={pending}>
                Approve
              </Button>
              <Button variant="danger" size="sm" onClick={reject} disabled={pending}>
                Reject
              </Button>
            </div>
          </div>
        )}
      </CardBody>
    </Card>
  );
}

function FieldRow({ k, v }: { k: string; v: string }) {
  if (!v) return null;
  const looksLikeUrl = /^https?:\/\//i.test(v);
  return (
    <>
      <span className="text-text-dim">{k}</span>
      {looksLikeUrl ? (
        <a
          href={v}
          target="_blank"
          rel="noreferrer"
          className="text-accent underline truncate"
        >
          {v}
        </a>
      ) : (
        <span className="truncate">{v}</span>
      )}
    </>
  );
}
