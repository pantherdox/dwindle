import { redirect } from "next/navigation";
import Link from "next/link";
import { Lock, ShieldCheck } from "lucide-react";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  getFounderDDRoom,
  listInvestorDDRooms,
  getDDActivity,
  getDDHeatmap,
} from "@/server/actions/dd-room";
import { FounderDDRoom } from "@/components/dd-room/founder-dashboard";
import { PaywallCTA } from "@/components/ui/paywall-cta";
import { userPlan } from "@/lib/payments/gating";
import { planAllows } from "@/lib/payments/plans";

export default async function DDRoomPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const me = await User.findById(session.user.id).select("role").lean<{ role?: string }>();

  if (me?.role === "investor") return <InvestorIndex />;

  // Default: founder dashboard. Lawyer/CA roles also see their own room when
  // they own a Startup; the action returns startup === null otherwise.
  const [data, activity, heatmap] = await Promise.all([
    getFounderDDRoom(),
    getDDActivity(30).catch(() => []),
    getDDHeatmap().catch(() => []),
  ]);

  if (!data.startup) {
    return (
      <PageGrid>
        <Card className="p-8 text-center">
          <ShieldCheck size={32} className="text-primary mx-auto" />
          <h1 className="font-display text-2xl mt-3">Create a startup first</h1>
          <p className="text-sm text-text-muted mt-2">
            DD Room is scoped to a startup. Set yours up on the My Startup tab to begin uploading documents.
          </p>
        </Card>
      </PageGrid>
    );
  }

  // Phase 7.3 — full DD Room editing is gated on Founder Pro. Free founders
  // see a read-only summary + the paywall CTA. Existing data isn't hidden;
  // they just can't add to it until they upgrade. This matches PRD §6.1.
  const plan = await userPlan(session.user.id);
  if (!planAllows(plan, "dd-room")) {
    return (
      <PageGrid>
        <PaywallCTA
          feature="dd-room"
          title="Unlock the Due Diligence Room"
          body="Founder Pro unlocks document folders, NDA-gated access, and per-investor watermarking. Cancel anytime."
        />
      </PageGrid>
    );
  }

  return <FounderDDRoom data={data} activity={activity} heatmap={heatmap} />;
}

async function InvestorIndex() {
  const { rooms } = await listInvestorDDRooms();
  return (
    <PageGrid>
      <div className="flex items-center gap-3 text-sm text-text-muted">
        <span className="text-text">DD Rooms</span>
        <span className="text-border-strong">|</span>
        <Badge tone="accent" className="font-mono inline-flex items-center gap-1">
          <Lock size={11} /> NDA-GATED
        </Badge>
      </div>
      <div>
        <h1 className="font-display text-3xl font-semibold">Your DD Rooms</h1>
        <p className="text-sm text-text-muted mt-1">
          Founders who&apos;ve granted you access (or are waiting on your NDA).
        </p>
      </div>
      {rooms.length === 0 ? (
        <Card className="p-8 text-center">
          <ShieldCheck size={32} className="text-text-dim mx-auto" />
          <p className="text-sm text-text-muted mt-3">
            No DD Room access yet. Express interest in a startup to request access.
          </p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {rooms.map((r) => (
            <Link key={r.startupId} href={`/dd-room/${r.startupId}`}>
              <Card className="p-5 hover:border-border-strong transition cursor-pointer">
                <div className="flex items-center justify-between">
                  <div className="font-medium truncate">{r.name}</div>
                  <Badge
                    tone={
                      r.status === "active"
                        ? "accent"
                        : r.status === "pending-nda"
                        ? "warning"
                        : "neutral"
                    }
                  >
                    {r.status === "pending-nda" ? "Sign NDA" : r.status === "active" ? "Active" : "Revoked"}
                  </Badge>
                </div>
                <div className="font-mono text-[10px] text-text-dim mt-3">
                  Click to open · secure &amp; watermarked
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </PageGrid>
  );
}
