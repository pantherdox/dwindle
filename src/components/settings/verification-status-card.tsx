import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { VerifiedBadge } from "@/components/ui/verified";
import type { VerificationView } from "@/server/actions/verification";
import type { Role } from "@/lib/types";

const STATUS_TONE: Record<
  VerificationView["status"],
  "neutral" | "primary" | "accent" | "warning" | "danger"
> = {
  none: "neutral",
  pending: "warning",
  verified: "accent",
  rejected: "danger",
};

const STATUS_COPY: Record<VerificationView["status"], string> = {
  none: "Not submitted",
  pending: "Under review",
  verified: "Verified",
  rejected: "Action required",
};

function nextSteps(view: VerificationView, role: Role): string {
  if (view.status === "verified") return "You're all set. The blue check shows on your profile and posts.";
  if (view.status === "pending") return "We typically review submissions within 48 hours. We'll notify you here.";
  if (view.status === "rejected") {
    return view.rejectionReason
      ? `Reviewer note: ${view.rejectionReason}. Fix the issue below and resubmit.`
      : "Your submission was rejected. Resubmit below.";
  }
  if (role === "founder") return "Upload your incorporation certificate and DPIIT/GST/EIN below.";
  if (role === "investor")
    return "Complete KYC + accreditation. We'll guide you through your provider's flow.";
  if (role === "lawyer") return "Enter your Bar Council registration and upload your certificate.";
  if (role === "ca") return "Enter your ICAI membership number and upload your practice certificate.";
  return "Complete the form below to get started.";
}

export function VerificationStatusCard({
  view,
  role,
  roleLabel,
}: {
  view: VerificationView;
  role: Role;
  roleLabel: string;
}) {
  return (
    <Card>
      <CardHeader className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <h2 className="font-semibold">
            {roleLabel} verification
            {view.status === "verified" && <VerifiedBadge className="ml-2" />}
          </h2>
        </div>
        <Badge tone={STATUS_TONE[view.status]}>{STATUS_COPY[view.status]}</Badge>
      </CardHeader>
      <CardBody className="space-y-3 text-sm">
        <p className="text-text-muted">{nextSteps(view, role)}</p>
        {view.submittedAt && (
          <div className="grid grid-cols-2 gap-2 text-xs text-text-dim">
            <span>Submitted</span>
            <span className="text-text-muted">
              {new Date(view.submittedAt).toLocaleString()}
            </span>
            {view.reviewedAt && (
              <>
                <span>Reviewed</span>
                <span className="text-text-muted">
                  {new Date(view.reviewedAt).toLocaleString()}
                </span>
              </>
            )}
            {view.autoCheck.provider && (
              <>
                <span>Auto-check</span>
                <span className="text-text-muted">
                  {view.autoCheck.provider} ({view.autoCheck.status ?? "—"})
                </span>
              </>
            )}
          </div>
        )}
      </CardBody>
    </Card>
  );
}
