// Phase 7.5 — Expire promotions past their endsAt.
//
// The Explore ranker keys off `status === "active"`. Without this cron, an
// expired promotion would keep ranking until restarted. We flip the status
// (no provider call: payment already settled).
import { connectDB } from "@/lib/db";
import { Promotion } from "@/models/Billing";

export async function runPromotionExpire() {
  await connectDB();
  const now = new Date();
  const res = await Promotion.updateMany(
    { status: "active", endsAt: { $lte: now } },
    { $set: { status: "expired" } }
  );
  return { expired: res.modifiedCount };
}
