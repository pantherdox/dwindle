// Phase 7.4 — Razorpay Route onboarding form (India pros).
//
// One-time structured KYC: legal name, business type, registered address.
// Submitting creates a Razorpay linked account and redirects to the Razorpay
// dashboard where the pro uploads PAN/AADHAAR docs. We track the resulting
// account ID; the `payoutsEnabled` flag flips on the
// `account.activated` webhook (currently the user re-opens the page after
// KYC and the activated_at check syncs it).
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { RazorpayRouteForm } from "@/components/settings/razorpay-route-form";
import type { Role } from "@/lib/types";

export default async function RazorpayOnboardingPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const me = await User.findById(session.user.id)
    .select("role name email billing")
    .lean<{
      role?: Role;
      name?: string;
      email?: string;
      billing?: { country?: string; razorpayAccountId?: string };
    }>();
  if (!me) redirect("/onboarding");
  if (me.role !== "lawyer" && me.role !== "ca") redirect("/settings/billing");
  if ((me.billing?.country ?? "US") !== "IN") redirect("/settings/billing");

  return (
    <RazorpayRouteForm
      defaults={{
        contactName: me.name ?? "",
        legalBusinessName: me.name ?? "",
      }}
      alreadyLinked={!!me.billing?.razorpayAccountId}
    />
  );
}
