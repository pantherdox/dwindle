import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { VerificationBanner } from "@/components/home/verification-banner";
import { StartupsForYou } from "@/components/feed/recommendations";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { getDealKanban, getNewDealFlow, getInvestorStats } from "@/server/actions/interests";
import { DealKanban } from "./deal-kanban";
import type { VerificationStatus } from "@/lib/types";

export async function InvestorHome() {
  const session = await auth();
  await connectDB();
  const me = session?.user?.id
    ? await User.findById(session.user.id)
        .select("name verification")
        .lean<{ name?: string; verification?: { status?: VerificationStatus } }>()
    : null;

  const [deals, flow, stats] = await Promise.all([
    getDealKanban(),
    getNewDealFlow(5),
    getInvestorStats(),
  ]);

  const firstName = (me?.name ?? "there").split(" ")[0];

  return (
    <PageGrid
      rightRail={
        <>
          <DealFlowRail flow={flow} />
          <StartupsForYou />
        </>
      }
    >
      <VerificationBanner status={me?.verification?.status ?? "none"} />
      <h1 className="font-display text-4xl font-semibold tracking-tight">
        Good morning, {firstName}.
      </h1>

      <Card className="px-5 py-3">
        <div className="flex items-center divide-x divide-border text-sm">
          <Stat label="Startups Watching" value={stats.watching} tone="primary" />
          <Stat label="Soft Committed" value={stats.softCommitted} tone="accent" />
          <Stat label="Deals Closed" value={stats.closed} tone="primary" />
        </div>
      </Card>

      <DealKanban initialDeals={deals} />

      <Card className="p-5">
        <h3 className="font-display text-base font-semibold">
          Co-investors in your network are watching
        </h3>
        <p className="text-sm text-text-muted mt-1">
          Pipeline activity from other investors will appear here as they update statuses.
        </p>
      </Card>
    </PageGrid>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone: "primary" | "accent";
}) {
  return (
    <div className="flex items-center gap-3 px-5 first:pl-0 last:pr-0">
      <span className="font-mono text-[10px] tracking-widest uppercase text-text-dim">
        {label}
      </span>
      <Badge tone={tone} className="text-sm font-mono">
        {value}
      </Badge>
    </div>
  );
}

function DealFlowRail({
  flow,
}: {
  flow: { id: string; name: string; sector: string; ask: string }[];
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-4">
        <h3 className="font-display text-base font-semibold">New Deal Flow</h3>
        <ArrowRight size={16} className="text-text-muted" />
      </div>
      {flow.length === 0 ? (
        <p className="text-sm text-text-dim">
          New startups matching your sectors will appear here.
        </p>
      ) : (
        <ul className="space-y-4">
          {flow.map((d) => (
            <li key={d.id}>
              <Link
                href={`/startup/${d.id}`}
                className="flex items-center gap-3 mb-2 hover:opacity-90"
              >
                <div className="h-8 w-8 rounded-lg bg-bg-elevated border border-border flex items-center justify-center font-mono text-xs">
                  {d.name[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{d.name}</div>
                  <div className="text-xs text-text-dim truncate">
                    {d.sector} · {d.ask}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
