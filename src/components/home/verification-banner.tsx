import Link from "next/link";
import { ShieldCheck } from "lucide-react";

const COPY: Record<string, { title: string; sub: string }> = {
  none: {
    title: "Get verified to unlock the full platform",
    sub: "Submit your details now — usually reviewed in under 48 hours.",
  },
  pending: {
    title: "Verification under review",
    sub: "We're checking your submission. You'll get a notification when we're done.",
  },
  rejected: {
    title: "Your verification needs another look",
    sub: "Open verification settings to see the reason and resubmit.",
  },
};

export function VerificationBanner({
  status,
}: {
  status: "none" | "pending" | "verified" | "rejected";
}) {
  if (status === "verified") return null;
  const copy = COPY[status];
  if (!copy) return null;
  return (
    <Link
      href="/settings/verification"
      className="block rounded-2xl border border-primary/30 bg-primary-soft/40 p-4 hover:bg-primary-soft/60 transition"
    >
      <div className="flex items-center gap-4">
        <div className="h-10 w-10 rounded-xl bg-primary/20 text-primary flex items-center justify-center">
          <ShieldCheck size={18} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="font-semibold text-sm">{copy.title}</div>
          <div className="text-xs text-text-muted mt-0.5">{copy.sub}</div>
        </div>
        <span className="text-xs font-mono uppercase text-primary">Complete →</span>
      </div>
    </Link>
  );
}
