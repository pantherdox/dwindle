import Link from "next/link";
import { Briefcase, Scale, Calculator, ArrowRight } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { VerifiedBadge } from "@/components/ui/verified";
import {
  getStartupRecommendations,
  getProfessionalRecommendations,
} from "@/server/actions/posts";

// Phase 10.6 — "Startups for you" panel surfaced on the investor home.
// Empty-state is handled inline — investors with no sector preferences see a
// CTA to set their interests rather than a dead grid.
export async function StartupsForYou() {
  const recs = await getStartupRecommendations(5);
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between mb-3">
        <h3 className="font-display text-base font-semibold">Startups for you</h3>
        <Link
          href="/explore"
          className="text-xs font-mono text-text-dim hover:text-text inline-flex items-center gap-1"
        >
          Explore <ArrowRight size={11} />
        </Link>
      </div>
      {recs.length === 0 ? (
        <p className="text-sm text-text-muted">
          Tell us a few sectors and we&apos;ll match you to fresh deal flow.{" "}
          <Link href="/settings/interests" className="text-primary hover:underline">
            Set interests →
          </Link>
        </p>
      ) : (
        <ul className="space-y-3">
          {recs.map((s) => (
            <li key={s.id}>
              <Link
                href={`/startup/${s.id}`}
                className="flex items-center gap-3 hover:opacity-90"
              >
                <div className="h-8 w-8 rounded-lg bg-bg-elevated border border-border flex items-center justify-center font-mono text-xs">
                  {s.name[0]}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate flex items-center gap-1">
                    {s.name}
                    {s.verified && <VerifiedBadge size={10} />}
                  </div>
                  <div className="text-xs text-text-dim truncate">
                    {s.sector} · {s.stage}
                  </div>
                </div>
                <Badge tone="accent" className="text-[10px] font-mono">
                  {s.raising}
                </Badge>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

const ROLE_ICON = {
  founder: Briefcase,
  investor: Briefcase,
  lawyer: Scale,
  ca: Calculator,
  admin: Briefcase,
};

// Phase 10.6 — "Professionals you might need" — rendered on the founder home.
// Recommendation is keyed by the founder's startup stage, so a "Series A"
// founder gets very different suggestions than an "idea" founder.
export async function ProfessionalsYouMightNeed() {
  const recs = await getProfessionalRecommendations(3);
  if (recs.length === 0) return null;
  return (
    <Card className="p-5">
      <h3 className="font-display text-base font-semibold mb-3">
        Professionals you might need
      </h3>
      <ul className="space-y-3">
        {recs.map((p) => {
          const Icon = ROLE_ICON[p.role] ?? Briefcase;
          return (
            <li key={p.id} className="flex items-center gap-3">
              <Avatar name={p.name} size="md" />
              <div className="flex-1 min-w-0">
                <div className="text-sm font-medium truncate">{p.name}</div>
                <div className="text-xs text-text-dim truncate inline-flex items-center gap-1">
                  <Icon size={10} /> {p.pitch}
                </div>
              </div>
              <Link
                href={`/services?role=${p.role}`}
                className="text-[11px] font-mono text-primary hover:text-primary-hover"
              >
                View →
              </Link>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
