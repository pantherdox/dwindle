import { adminListVerificationQueue } from "@/server/actions/verification";
import { VerificationQueueClient } from "@/components/admin/verification-queue-client";

export default async function AdminVerificationPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; status?: string }>;
}) {
  const sp = await searchParams;
  const role = (["founder", "investor", "lawyer", "ca"] as const).find(
    (r) => r === sp.role
  );
  const status = (["pending", "verified", "rejected"] as const).find(
    (s) => s === sp.status
  );
  const data = await adminListVerificationQueue({
    role,
    status: status ?? "pending",
  });
  return <VerificationQueueClient initial={data} filter={{ role, status: status ?? "pending" }} />;
}
