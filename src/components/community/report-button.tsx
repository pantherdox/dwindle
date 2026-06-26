"use client";
import { useState, useTransition } from "react";
import { Flag } from "lucide-react";
import { Button } from "@/components/ui/button";
import { reportTarget } from "@/server/actions/reports";

const CATEGORIES = [
  { value: "spam", label: "Spam" },
  { value: "harassment", label: "Harassment" },
  { value: "fraud", label: "Fraud / scam" },
  { value: "impersonation", label: "Impersonation" },
  { value: "nsfw", label: "Inappropriate content" },
  { value: "other", label: "Other" },
] as const;

type TargetType = "user" | "post" | "comment" | "message" | "startup";

export function ReportButton({
  targetType,
  targetId,
  label = "Report",
  variant = "ghost",
  size = "sm",
}: {
  targetType: TargetType;
  targetId: string;
  label?: string;
  variant?: "ghost" | "outline" | "danger";
  size?: "sm" | "md";
}) {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]["value"]>("spam");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, start] = useTransition();

  const submit = () => {
    if (reason.trim().length < 2) {
      setError("Please describe the issue briefly.");
      return;
    }
    setError(null);
    start(async () => {
      try {
        await reportTarget({
          targetType,
          targetId,
          reason: reason.trim(),
          category,
        });
        setDone(true);
        setTimeout(() => {
          setOpen(false);
          setDone(false);
          setReason("");
        }, 1500);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to send report");
      }
    });
  };

  return (
    <>
      <Button
        variant={variant}
        size={size}
        onClick={() => setOpen(true)}
        aria-label={label}
        className="text-text-muted hover:text-danger"
      >
        <Flag size={14} /> {label}
      </Button>
      {open && (
        <div
          className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-2xl border border-border bg-surface p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 className="font-semibold mb-1">Report {targetType}</h3>
            <p className="text-xs text-text-muted mb-4">
              Reports are reviewed by our team. Repeated reports auto-hide content
              from public surfacing.
            </p>
            {done ? (
              <p className="text-sm text-accent">Thanks — we&apos;ll take a look.</p>
            ) : (
              <>
                <div className="flex flex-wrap gap-1 mb-3">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.value}
                      onClick={() => setCategory(c.value)}
                      type="button"
                      className={
                        "px-2 h-7 rounded-md text-xs " +
                        (category === c.value
                          ? "bg-primary text-white"
                          : "bg-surface-2 text-text-muted hover:text-text")
                      }
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="What happened?"
                  className="min-h-20 w-full rounded-lg border border-border bg-bg-elevated px-3 py-2 text-sm placeholder:text-text-dim"
                />
                {error && <p className="text-xs text-danger mt-2">{error}</p>}
                <div className="flex justify-end gap-2 mt-4">
                  <Button variant="outline" size="sm" onClick={() => setOpen(false)}>
                    Cancel
                  </Button>
                  <Button variant="danger" size="sm" onClick={submit} disabled={pending}>
                    {pending ? "Sending…" : "Send report"}
                  </Button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
