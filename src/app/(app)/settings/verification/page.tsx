import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { getOwnVerification } from "@/server/actions/verification";
import { VerificationStatusCard } from "@/components/settings/verification-status-card";
import { FounderVerificationForm } from "@/components/settings/founder-verification-form";
import { InvestorVerificationForm } from "@/components/settings/investor-verification-form";
import { LawyerVerificationForm } from "@/components/settings/lawyer-verification-form";
import { CAVerificationForm } from "@/components/settings/ca-verification-form";

export default async function VerificationSettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const u = await User.findById(session.user.id).lean<{ role?: Role }>();
  if (!u?.role) redirect("/onboarding");
  if (u.role === "admin") redirect("/admin/verification");

  const { view } = await getOwnVerification();

  return (
    <div className="px-6 py-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-display mb-1">Verification</h1>
      <p className="text-sm text-text-muted mb-6">
        The blue check tells the network you&apos;re who you say you are. We review every submission manually within 48 hours.
      </p>

      <VerificationStatusCard view={view} role={u.role} roleLabel={ROLE_LABEL[u.role]} />

      <div className="mt-6">
        {view.status !== "verified" && (
          <>
            {u.role === "founder" && <FounderVerificationForm initial={view} />}
            {u.role === "investor" && <InvestorVerificationForm initial={view} />}
            {u.role === "lawyer" && <LawyerVerificationForm initial={view} />}
            {u.role === "ca" && <CAVerificationForm initial={view} />}
          </>
        )}
      </div>
    </div>
  );
}
