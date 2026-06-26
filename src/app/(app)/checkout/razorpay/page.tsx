// Phase 7.1 — Razorpay Checkout opener.
//
// Razorpay has no hosted "Checkout Session" like Stripe; instead, a JS SDK
// opens an in-page modal that takes the Order ID and collects payment.
// This page is the bridge: it receives the order ID + kind from a server
// action redirect, loads checkout.razorpay.com, and opens the modal.
//
// Success/cancel always come back to this app — the order_paid webhook is
// what actually flips booking/promotion state. The page just navigates the
// user somewhere sensible after the modal closes.

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { RazorpayOpener } from "@/components/payments/razorpay-opener";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, key: string) {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

export default async function RazorpayCheckoutPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const sp = await searchParams;
  const orderId = pickStr(sp, "order") ?? "";
  const bookingId = pickStr(sp, "booking") ?? "";
  const promotionId = pickStr(sp, "promotion") ?? "";
  if (!orderId) redirect("/home");

  await connectDB();
  const me = await User.findById(session.user.id)
    .select("email name billing")
    .lean<{ email?: string; name?: string; billing?: { country?: string } }>();

  const keyId = process.env.RAZORPAY_KEY_ID ?? "";
  // We don't expose the secret. The key id is public by design.
  const returnUrl = bookingId
    ? `/bookings/${bookingId}`
    : promotionId
    ? `/my-startup?promoted=1`
    : "/home";

  return (
    <RazorpayOpener
      keyId={keyId}
      orderId={orderId}
      name="Dwindle"
      description={bookingId ? `Booking ${bookingId.slice(-6).toUpperCase()}` : "Promoted listing"}
      prefill={{
        name: me?.name ?? "",
        email: me?.email ?? "",
      }}
      notes={{
        bookingId,
        promotionId,
        userId: session.user.id,
        kind: bookingId ? "booking" : "promotion",
      }}
      returnUrl={returnUrl}
    />
  );
}
