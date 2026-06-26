import { notFound } from "next/navigation";
import Link from "next/link";
import {
  Lock,
  AlertTriangle,
  Lightbulb,
  TrendingUp,
  CircleCheck,
  ArrowRight,
  Link2,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { VerifiedBadge } from "@/components/ui/verified";
import { getStartup, getStartupActivity, incrementStartupView } from "@/server/actions/startups";
import { StartupActions } from "@/components/startup/startup-actions";

export default async function StartupDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const s = await getStartup(id);
  if (!s) notFound();

  // Fire-and-forget view bump; do not block render.
  await incrementStartupView(id).catch(() => undefined);
  const activity = await getStartupActivity(id);

  return (
    <div>
      <div className="relative h-56 bg-gradient-to-r from-violet-700/40 via-fuchsia-700/30 to-cyan-700/30">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(139,92,246,0.4),transparent_60%),radial-gradient(circle_at_80%_60%,rgba(34,211,238,0.25),transparent_60%)]" />
      </div>

      <div className="px-6 -mt-12 pb-12 max-w-7xl mx-auto">
        <div className="flex items-start gap-5">
          <div className="h-24 w-24 rounded-2xl bg-bg-elevated border border-border-strong flex items-center justify-center font-display text-3xl text-primary shadow-xl">
            {s.name[0]}
          </div>
          <div className="flex-1 pt-4">
            <div className="flex items-center gap-2 font-display text-3xl font-semibold">
              {s.name}
              {s.verified && <VerifiedBadge size={20} />}
            </div>
            <p className="mt-1 text-text-muted max-w-2xl">{s.tagline}</p>
            <div className="mt-3 flex items-center gap-2 flex-wrap">
              <Badge tone="primary">{s.sector}</Badge>
              <Badge tone="primary">{s.stage}</Badge>
              <Badge>{s.geography}</Badge>
            </div>
          </div>
          <StartupActions startupId={s.id} />
        </div>

        <div className="mt-8 grid grid-cols-1 lg:grid-cols-[1fr_320px] gap-6">
          <div className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              <Stat label="Raising" value={s.raising} />
              <Stat label="Valuation" value={s.valuationCap} />
              <Stat label="Team Size" value={String(s.teamSize)} />
              <Stat label="Founded" value={String(s.founded)} />
            </div>

            <Section
              icon={<AlertTriangle size={16} className="text-danger" />}
              iconBg="bg-danger/15"
              title="The Problem"
            >
              {s.problem || "No problem statement yet."}
            </Section>

            <Section
              icon={<Lightbulb size={16} className="text-accent" />}
              iconBg="bg-accent-soft"
              title="The Solution"
            >
              <p className="mb-4">{s.solution || "No solution write-up yet."}</p>
              {s.highlights.length > 0 && (
                <div className="grid sm:grid-cols-3 gap-3">
                  {s.highlights.map((h) => (
                    <div
                      key={h.title}
                      className="rounded-xl border border-border bg-bg-elevated p-4"
                    >
                      <div className="h-7 w-7 rounded-lg bg-surface flex items-center justify-center mb-2">
                        <span className="font-mono text-xs text-primary">◇</span>
                      </div>
                      <div className="text-sm font-medium">{h.title}</div>
                      <div className="text-xs text-text-dim mt-0.5">{h.description}</div>
                    </div>
                  ))}
                </div>
              )}
            </Section>

            {s.traction.length > 0 && (
              <Section
                icon={<TrendingUp size={16} className="text-primary" />}
                iconBg="bg-primary-soft"
                title="Traction"
              >
                <ul className="space-y-2.5">
                  {s.traction.map((t) => (
                    <li key={t} className="flex items-start gap-2">
                      <CircleCheck size={16} className="text-accent mt-0.5 shrink-0" />
                      <span className="text-sm">{t}</span>
                    </li>
                  ))}
                </ul>
              </Section>
            )}

            {s.deckRestricted && (
              <Card className="p-8 text-center">
                <div className="h-12 w-12 mx-auto rounded-full bg-bg-elevated border border-border flex items-center justify-center mb-3">
                  <Lock size={18} className="text-text-muted" />
                </div>
                <div className="font-display text-lg font-semibold">Pitch Deck Restricted</div>
                <p className="text-sm text-text-muted max-w-md mx-auto mt-1">
                  Access to the comprehensive data room and pitch deck requires founder approval.
                </p>
                <Button variant="outline" className="mt-4">
                  Request Access
                </Button>
              </Card>
            )}
          </div>

          <aside className="space-y-4">
            <Card className="p-5 bg-gradient-to-br from-primary/30 via-primary/10 to-primary/5 border-primary/40">
              <h3 className="font-display text-lg font-semibold">Express Interest</h3>
              <p className="text-sm text-text-muted mt-1">
                Connect directly with the founders to discuss investment opportunities or request
                DD access.
              </p>
              <StartupActions startupId={s.id} variant="cta" />
              <Link
                href="/dd-room"
                className="mt-3 flex items-center justify-between text-sm text-text px-2"
              >
                Request DD Room Access <ArrowRight size={14} />
              </Link>
            </Card>

            <Card className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h4 className="font-display text-base font-semibold">Investor Activity</h4>
                <Badge tone="accent" className="font-mono text-[10px]">
                  ● Live
                </Badge>
              </div>
              <div className="flex items-center gap-2 mb-3">
                <span className="text-sm text-text-muted">{activity.watching} investors watching</span>
              </div>
              {activity.recent.length === 0 ? (
                <p className="text-xs text-text-dim">No recent investor activity yet.</p>
              ) : (
                activity.recent.map((r, i) => (
                  <div
                    key={i}
                    className="text-xs text-text-muted rounded-lg bg-bg-elevated border border-border p-3 mb-2 last:mb-0"
                  >
                    <div>{r.name}</div>
                    <div className="text-text-dim mt-0.5">{r.ago}</div>
                  </div>
                ))
              )}
            </Card>

            <Card className="p-5">
              <h4 className="font-display text-base font-semibold mb-3">Founders</h4>
              {s.founders.length === 0 ? (
                <p className="text-xs text-text-dim">No founders listed.</p>
              ) : (
                <ul className="space-y-3">
                  {s.founders.map((f) => (
                    <li key={f.id} className="flex items-center gap-3">
                      <Avatar name={f.name} src={f.avatarUrl} size="md" />
                      <div className="flex-1 min-w-0">
                        <div className="text-sm font-medium flex items-center gap-1">
                          {f.name}
                          <Link2 size={12} className="text-info" />
                        </div>
                        <div className="text-xs text-text-dim">{f.role}</div>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          </aside>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <Card className="px-4 py-3">
      <div className="font-mono text-[10px] tracking-widest uppercase text-text-dim">{label}</div>
      <div className="font-mono text-xl mt-1">{value}</div>
    </Card>
  );
}

function Section({
  icon,
  iconBg,
  title,
  children,
}: {
  icon: React.ReactNode;
  iconBg: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <Card className="p-5">
      <div className="flex items-center gap-2 mb-3">
        <div className={`h-7 w-7 rounded-lg ${iconBg} flex items-center justify-center`}>{icon}</div>
        <h3 className="font-display text-lg font-semibold">{title}</h3>
      </div>
      <div className="text-[15px] text-text-muted leading-relaxed">{children}</div>
    </Card>
  );
}
