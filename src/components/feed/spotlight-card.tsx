import { Sparkles } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";

// Phase 8.7 — spotlight rendered as a feed card. Surfaced for users who
// don't follow the spotlighted member yet.
export function SpotlightCard({
  spotlight,
}: {
  spotlight: {
    userId: string;
    name: string;
    avatarUrl?: string;
    role: string;
    subtitle: string;
    blurb: string;
  };
}) {
  return (
    <Card className="overflow-hidden border-primary/30">
      <div className="p-5">
        <div className="flex items-center gap-2 mb-3">
          <Badge tone="primary" className="font-mono uppercase tracking-widest text-[10px]">
            <Sparkles size={10} /> Spotlight
          </Badge>
          <span className="text-[10px] uppercase tracking-widest text-text-dim font-mono">
            {spotlight.role}
          </span>
        </div>
        <div className="flex items-start gap-3">
          <Avatar name={spotlight.name} src={spotlight.avatarUrl} size="lg" />
          <div className="flex-1 min-w-0">
            <div className="text-base font-semibold">{spotlight.name}</div>
            <div className="text-xs text-text-dim mt-0.5">{spotlight.subtitle}</div>
            {spotlight.blurb && (
              <p className="mt-3 text-sm text-text-muted leading-relaxed">{spotlight.blurb}</p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
