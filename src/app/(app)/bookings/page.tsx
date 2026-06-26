import { listMyBookings } from "@/server/actions/bookings";
import { BookingsListShell } from "@/components/bookings/list-shell";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, key: string) {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

const STATUSES = [
  "requested",
  "accepted",
  "in-progress",
  "delivered",
  "completed",
  "cancelled",
  "disputed",
] as const;

export default async function BookingsListPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const role = (pickStr(sp, "role") as "client" | "professional" | undefined) ?? undefined;
  const status = STATUSES.find((s) => s === pickStr(sp, "status"));

  const bookings = await listMyBookings({ role, status });
  return <BookingsListShell bookings={bookings} initialRole={role ?? "all"} initialStatus={status ?? "all"} />;
}
