import { adminListModerationFlags } from "@/server/actions/moderation";
import { ModerationFlagsClient } from "@/components/admin/moderation-flags-client";

export default async function AdminModerationPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const sp = await searchParams;
  const status = (["open", "dismissed", "actioned"] as const).find((s) => s === sp.status);
  const data = await adminListModerationFlags({ status: status ?? "open" });
  return <ModerationFlagsClient initial={data} status={status ?? "open"} />;
}
