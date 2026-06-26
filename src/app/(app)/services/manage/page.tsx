import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { listMyServices, getMyAvailability } from "@/server/actions/services";
import { ServicesManageShell } from "@/components/services/manage-shell";
import type { Role } from "@/lib/types";

export default async function ServicesManagePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const me = await User.findById(session.user.id)
    .select("role verification verified consultant")
    .lean<{
      role?: Role;
      verification?: { status?: string };
      verified?: boolean;
      consultant?: { gstin?: string };
    }>();
  if (!me) redirect("/onboarding");
  if (me.role !== "lawyer" && me.role !== "ca") {
    redirect("/services");
  }

  const [services, availability] = await Promise.all([
    listMyServices(),
    getMyAvailability(),
  ]);

  const verified =
    me.verification?.status === "verified" || !!me.verified;

  return (
    <ServicesManageShell
      services={services}
      availability={availability}
      verified={verified}
      hasGSTIN={!!me.consultant?.gstin}
    />
  );
}
