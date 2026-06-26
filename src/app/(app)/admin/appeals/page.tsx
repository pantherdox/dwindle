import { adminListAppeals } from "@/server/actions/reviews";
import { AppealsQueueClient } from "@/components/admin/appeals-queue-client";

export default async function AdminAppealsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await searchParams;
  const status = sp.status === "resolved" ? "resolved" : "pending";
  const data = await adminListAppeals(status);
  return <AppealsQueueClient initial={data} status={status} />;
}
