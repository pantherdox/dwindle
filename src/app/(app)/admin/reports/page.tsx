import { adminListReports } from "@/server/actions/reports";
import { ReportsQueueClient } from "@/components/admin/reports-queue-client";

export default async function AdminReportsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await searchParams;
  const status = (["open", "dismissed", "actioned"] as const).find((s) => s === sp.status);
  const data = await adminListReports({ status: status ?? "open" });
  return <ReportsQueueClient initial={data} status={status ?? "open"} />;
}
