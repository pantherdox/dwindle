import { Users, Flag } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { getOwnStartup } from "@/server/actions/my-startup";
import { MilestoneTimeline } from "@/components/my-startup/milestone-timeline";
import { VisibilityControl } from "@/components/my-startup/visibility-control";
import { PromoteCard } from "@/components/my-startup/promote-card";
import {
  listPromoPacks,
  getActivePromotionForStartup,
} from "@/server/actions/promotions";
import { Button } from "@/components/ui/button";
import Link from "next/link";

export default async function MyStartupPage() {
  const data = await getOwnStartup();
  const packs = await listPromoPacks();
  const activePromo = data ? await getActivePromotionForStartup(data.id) : null;

  if (!data) {
    return (
      <div className="px-6 py-12 max-w-3xl mx-auto">
        <Card className="p-10 text-center">
          <h1 className="font-display text-2xl font-semibold">You don't have a startup yet</h1>
          <p className="text-sm text-text-muted mt-2">
            Create your startup profile to start tracking milestones and meeting investors.
          </p>
          <Link href="/explore" className="inline-block mt-6">
            <Button>Browse the ecosystem</Button>
          </Link>
        </Card>
      </div>
    );
  }

  return (
    <PageGrid>
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-5xl font-semibold leading-tight text-text-muted">
            {data.name}
          </h1>
          <div className="mt-4 flex items-center gap-4 text-sm text-text-muted">
            <span className="inline-flex items-center gap-1">
              <Users size={14} /> Followed by {data.followedByInvestors} Investors
            </span>
          </div>
        </div>
        <div className="flex items-start gap-4">
          <Badge tone="primary" className="px-3 py-1 font-mono text-xs">
            Round: {data.stage}
          </Badge>
          <div className="text-right">
            <div className="font-display text-lg font-semibold">
              {data.progress.achieved} of {data.progress.total} hit
            </div>
            <div className="text-xs text-text-dim">Milestone Progress</div>
          </div>
          <div className="h-9 w-9 rounded-full border border-primary/40 flex items-center justify-center">
            <Flag size={16} className="text-primary" />
          </div>
        </div>
      </div>

      <VisibilityControl
        initial={data.visibility}
        founderVerified={data.ownerVerified}
      />

      <MilestoneTimeline milestones={data.milestones} />

      <PromoteCard
        startupId={data.id}
        packs={packs}
        activeUntil={activePromo?.endsAt ? activePromo.endsAt.toISOString() : null}
      />
    </PageGrid>
  );
}
