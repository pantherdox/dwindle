import { adminListDisputes } from "@/server/actions/disputes";
import { DisputesQueueClient } from "@/components/admin/disputes-queue-client";

export default async function AdminDisputesPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await searchParams;
  const status = (["open", "investigating", "resolved"] as const).find((s) => s === sp.status);
  const data = await adminListDisputes(status ?? "open");
  return <DisputesQueueClient initial={data} status={status ?? "open"} />;
}
