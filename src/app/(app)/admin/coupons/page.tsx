// Phase 7.7 — Admin coupon list + create.
//
// Codes here must also exist on Stripe and/or Razorpay with the same code
// for the discount math to actually apply at checkout. This page just owns
// the catalog + validity rules.
import { adminListCoupons } from "@/server/actions/coupons";
import { CouponsShell } from "@/components/admin/coupons-shell";

export default async function AdminCouponsPage() {
  const coupons = await adminListCoupons();
  return <CouponsShell coupons={coupons} />;
}
