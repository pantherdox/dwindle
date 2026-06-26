import Link from "next/link";
import { redirect } from "next/navigation";
import { Bell, ShieldCheck, FileText, CreditCard, Sparkles } from "lucide-react";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { Card, CardBody } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { Role } from "@/lib/types";

export default async function SettingsIndex() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const u = await User.findById(session.user.id).lean<{
    role?: Role;
    verified?: boolean;
    verification?: { status?: string };
  }>();
  if (!u?.role) redirect("/onboarding");

  const verificationBadge =
    u.verification?.status === "verified"
      ? { tone: "accent" as const, label: "Verified" }
      : u.verification?.status === "pending"
      ? { tone: "warning" as const, label: "Pending" }
      : u.verification?.status === "rejected"
      ? { tone: "danger" as const, label: "Action required" }
      : { tone: "neutral" as const, label: "Not submitted" };

  return (
    <div className="px-6 py-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-display mb-6">Settings</h1>
      <div className="space-y-3">
        <Link href="/settings/notifications" className="block">
          <Card className="hover:border-border-strong transition">
            <CardBody className="flex items-center gap-4">
              <Bell size={20} className="text-text-muted" />
              <div className="flex-1 min-w-0">
                <div className="font-medium">Notifications</div>
                <div className="text-xs text-text-muted">
                  In-app, email, and web push preferences
                </div>
              </div>
            </CardBody>
          </Card>
        </Link>
        <Link href="/settings/billing" className="block">
          <Card className="hover:border-border-strong transition">
            <CardBody className="flex items-center gap-4">
              <CreditCard size={20} className="text-text-muted" />
              <div className="flex-1 min-w-0">
                <div className="font-medium">Billing</div>
                <div className="text-xs text-text-muted">
                  Plan, invoices{u.role === "lawyer" || u.role === "ca" ? ", payouts, GSTIN" : ""}
                </div>
              </div>
            </CardBody>
          </Card>
        </Link>
        <Link href="/settings/interests" className="block">
          <Card className="hover:border-border-strong transition">
            <CardBody className="flex items-center gap-4">
              <Sparkles size={20} className="text-text-muted" />
              <div className="flex-1 min-w-0">
                <div className="font-medium">Interests</div>
                <div className="text-xs text-text-muted">
                  Sectors and geos that bias your News feed
                </div>
              </div>
            </CardBody>
          </Card>
        </Link>
        <Link href="/pricing" className="block">
          <Card className="hover:border-border-strong transition">
            <CardBody className="flex items-center gap-4">
              <FileText size={20} className="text-text-muted" />
              <div className="flex-1 min-w-0">
                <div className="font-medium">Plans & pricing</div>
                <div className="text-xs text-text-muted">
                  Upgrade, change tier, or apply a promo code
                </div>
              </div>
            </CardBody>
          </Card>
        </Link>
        {u.role !== "admin" && (
          <Link href="/settings/verification" className="block">
            <Card className="hover:border-border-strong transition">
              <CardBody className="flex items-center gap-4">
                <ShieldCheck size={20} className="text-text-muted" />
                <div className="flex-1 min-w-0">
                  <div className="font-medium flex items-center gap-2">
                    Verification
                    <Badge tone={verificationBadge.tone}>{verificationBadge.label}</Badge>
                  </div>
                  <div className="text-xs text-text-muted">
                    Get the blue check and unlock the full platform
                  </div>
                </div>
              </CardBody>
            </Card>
          </Link>
        )}
      </div>
    </div>
  );
}
