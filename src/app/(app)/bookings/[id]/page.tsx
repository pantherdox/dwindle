import { notFound } from "next/navigation";
import { getBooking } from "@/server/actions/bookings";
import { BookingDetailShell } from "@/components/bookings/detail-shell";

export default async function BookingDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const data = await getBooking(id);
  if (!data) notFound();
  return <BookingDetailShell data={data} />;
}
