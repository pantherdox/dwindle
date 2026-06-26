"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, Clock, Users } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { cn } from "@/lib/cn";
import type { ProposalDTO } from "@/server/actions/proposals";
import type { Role } from "@/lib/types";

export function ProposalsListShell({
  proposals,
  scope,
  role,
}: {
  proposals: ProposalDTO[];
  scope: "mine" | "open" | "respond";
  role?: Role;
}) {
  const router = useRouter();
  const isPro = role === "lawyer" || role === "ca";

  const tabs: { key: typeof scope; label: string }[] = [
    isPro
      ? { key: "respond", label: "Open to me" }
      : { key: "mine", label: "My briefs" },
    { key: "open", label: "All open" },
    isPro ? { key: "mine", label: "Mine" } : { key: "respond", label: "Find a pro" },
  ];

  return (
    <PageGrid>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-3xl font-semibold">Briefs</h1>
          <p className="text-sm text-text-muted mt-1">
            Post a need, eligible pros respond with a quote, you pick one. Briefs expire after 7 days.
          </p>
        </div>
        <Link href="/proposals/new">
          <Button size="md">
            <Sparkles size={16} /> Post a brief
          </Button>
        </Link>
      </div>

      <div className="inline-flex rounded-lg border border-border bg-surface p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => router.push(`/proposals?scope=${t.key}`)}
            className={cn(
              "px-3 h-8 text-xs rounded-md transition",
              scope === t.key ? "bg-bg-elevated text-text" : "text-text-muted hover:text-text"
            )}
          >
            {t.label}
          </button>
        ))}
      </div>

      {proposals.length === 0 ? (
        <Card className="p-10 text-center text-text-muted">
          {scope === "mine"
            ? "You haven't posted any briefs yet."
            : "No open briefs right now."}
        </Card>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {proposals.map((p) => (
            <Link key={p.id} href={`/proposals/${p.id}`}>
              <Card className="p-5 hover:border-border-strong transition flex flex-col gap-3 h-full">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-display text-lg font-semibold leading-snug line-clamp-2">
                    {p.title}
                  </div>
                  <Badge
                    tone={p.status === "open" ? "primary" : p.status === "awarded" ? "accent" : "neutral"}
                    className="capitalize"
                  >
                    {p.status}
                  </Badge>
                </div>
                <p className="text-sm text-text-muted line-clamp-3">{p.brief}</p>
                <div className="flex items-center gap-3 text-xs text-text-muted">
                  {p.budgetMin || p.budgetMax ? (
                    <span>
                      ₹{(p.budgetMin || 0).toLocaleString("en-IN")}
                      {" – "}
                      ₹{(p.budgetMax || 0).toLocaleString("en-IN")}
                    </span>
                  ) : (
                    <span>Open budget</span>
                  )}
                  {p.targetRole !== "any" && (
                    <Badge tone="outline" className="capitalize">
                      {p.targetRole}
                    </Badge>
                  )}
                </div>
                <div className="flex items-center justify-between mt-auto pt-3 border-t border-border text-[11px] text-text-dim">
                  <div className="flex items-center gap-2">
                    {p.client && <Avatar name={p.client.name} src={p.client.avatarUrl} size="xs" />}
                    <span>{p.client?.name ?? "Founder"} · {p.createdAgo}</span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="flex items-center gap-1">
                      <Users size={11} /> {p.replies.length}
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock size={11} /> {p.expiresIn} left
                    </span>
                  </div>
                </div>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </PageGrid>
  );
}
