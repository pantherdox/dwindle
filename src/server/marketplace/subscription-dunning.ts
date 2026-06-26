// Phase 7.9 — Sweep grace-period subscriptions.
//
// The provider's webhook is the primary signal for dunning (it tells us when
// each retry fails). This cron is a safety net for two cases:
//
//   1. The provider's smart-retry window has closed but we never got the
//      final webhook (Stripe sometimes drops the last invoice.payment_failed
//      after the 3rd retry). Anything in `past_due` whose
//      `lastInvoiceFailureAt` is older than the grace window gets
//      downgraded.
//
//   2. We need to nag the user with a fresh email every 48h while they're in
//      grace. The first nag is sent from the webhook; this cron is what
//      keeps the pressure on.
//
// Runs every 6h (see vercel.json).

import { connectDB } from "@/lib/db";
import { Subscription } from "@/models/Billing";
import { User } from "@/models/User";
import { dispatchNotification } from "@/server/actions/notifications";

const GRACE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
const NAG_INTERVAL_MS = 48 * 60 * 60 * 1000;

export async function runSubscriptionDunning() {
  await connectDB();
  const cutoff = new Date(Date.now() - GRACE_WINDOW_MS);
  const downgrades = await Subscription.find({
    status: "past_due",
    lastInvoiceFailureAt: { $lte: cutoff },
  }).lean<{ _id?: unknown; user?: unknown; providerSubscriptionId?: string }[]>();

  let downgraded = 0;
  for (const s of downgrades) {
    await Subscription.updateOne(
      { _id: s._id },
      { $set: { status: "cancelled", cancelledAt: new Date() } }
    );
    await User.updateOne(
      { _id: s.user },
      {
        $set: {
          "billing.plan": "free",
          "billing.planStatus": "cancelled",
          "billing.inGrace": false,
        },
      }
    );
    await dispatchNotification({
      userId: String(s.user),
      type: "invoiceIssued",
      payload: {
        title: "Your subscription was cancelled",
        body: "We exhausted the retry window. You're back on the Free plan; subscribe again to restore access.",
        url: "/settings/billing",
      },
    }).catch(() => {});
    downgraded += 1;
  }

  // Nag everyone still in grace if we haven't pinged in NAG_INTERVAL_MS.
  const stillInGrace = await Subscription.find({
    status: "past_due",
    lastInvoiceFailureAt: { $gt: cutoff },
  }).lean<{ _id?: unknown; user?: unknown; updatedAt?: Date }[]>();
  let nagged = 0;
  for (const s of stillInGrace) {
    const last = s.updatedAt ? new Date(s.updatedAt).getTime() : 0;
    if (Date.now() - last < NAG_INTERVAL_MS) continue;
    await dispatchNotification({
      userId: String(s.user),
      type: "invoiceIssued",
      payload: {
        title: "Your payment is still failing",
        body: "We'll keep retrying for a few more days. Update your payment method to avoid losing access.",
        url: "/settings/billing",
      },
    }).catch(() => {});
    await Subscription.updateOne({ _id: s._id }, { $set: { updatedAt: new Date() } });
    nagged += 1;
  }
  return { downgraded, nagged };
}
