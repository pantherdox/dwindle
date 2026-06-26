import { notFound } from "next/navigation";
import { Lock, ShieldCheck, Clock } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getInvestorDDRoom } from "@/server/actions/dd-room";
import { InvestorDDRoom } from "@/components/dd-room/investor-viewer";

export default async function Page({
  params,
}: {
  params: Promise<{ startupId: string }>;
}) {
  const { startupId } = await params;
  const view = await getInvestorDDRoom(startupId);

  if (view.state === "no-access") {
    // Acceptance: 404 (not 403) so we don't leak whether the room exists.
    notFound();
  }

  if (view.state === "expired") {
    return (
      <PageGrid>
        <Card className="p-8 text-center">
          <Clock size={32} className="text-warning mx-auto" />
          <h1 className="font-display text-2xl mt-3">Access expired</h1>
          <p className="text-sm text-text-muted mt-2">
            Your time-bound access to this DD Room ended. Ask the founder to extend it.
          </p>
        </Card>
      </PageGrid>
    );
  }

  if (view.state === "pending-nda") {
    return (
      <InvestorDDRoom
        mode="pending-nda"
        startupId={startupId}
        nda={view.nda}
      />
    );
  }

  return <InvestorDDRoom mode="active" view={view} />;
}
