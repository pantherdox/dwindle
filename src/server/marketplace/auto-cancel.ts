import { revalidatePath } from "next/cache";
import { Booking } from "@/models/Service";
import { connectDB } from "@/lib/db";
import { dispatchNotification } from "@/server/actions/notifications";
import { toId } from "@/server/actions/_util";

// Phase 6.3 — sweep `requested` bookings that have aged past their accept
// window. Pure data-layer helper; the caller decides who is authorised.
export async function runBookingAutoCancel() {
  await connectDB();
  const cutoff = new Date();
  const expired = await Booking.find({
    status: "requested",
    autoCancelAt: { $lte: cutoff },
  });
  let count = 0;
  for (const b of expired) {
    b.status = "cancelled";
    b.cancelledAt = new Date();
    b.cancelReason = "Professional did not accept within 48 hours.";
    if (b.escrowState === "held") b.escrowState = "refunded";
    await b.save();
    await dispatchNotification({
      userId: toId(b.client),
      type: "bookingCancelled",
      payload: {
        title: "Booking auto-cancelled",
        body: "The professional did not respond in 48 hours. Your payment is being refunded.",
        url: `/bookings/${toId(b._id)}`,
      },
    });
    count++;
  }
  revalidatePath("/bookings");
  return { cancelled: count };
}
