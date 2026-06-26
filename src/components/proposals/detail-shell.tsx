"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Clock, AlertTriangle, CheckCircle2 } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Avatar } from "@/components/ui/avatar";
import type { ProposalDTO } from "@/server/actions/proposals";
import {
  submitProposalReply,
  awardProposal,
  cancelProposal,
} from "@/server/actions/proposals";
import type { Role } from "@/lib/types";

export function ProposalDetailShell({
  proposal,
  meId,
  role,
}: {
  proposal: ProposalDTO;
  meId: string;
  role?: Role;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  const isOwner = proposal.client?.id === meId;
  const isPro = role === "lawyer" || role === "ca";
  const hasReplied = proposal.replies.some((r) => r.professional?.id === meId);
  const canRespond = isPro && proposal.status === "open" && !isOwner && !hasReplied;

  function run(name: string, fn: () => Promise<unknown>) {
    setErr(null);
    start(async () => {
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setErr(`${name}: ${(e as Error).message}`);
      }
    });
  }

  return (
    <PageGrid>
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div>
              <div className="flex items-center gap-2 flex-wrap mb-2">
                <Badge
                  tone={
                    proposal.status === "open"
                      ? "primary"
                      : proposal.status === "awarded"
                      ? "accent"
                      : "neutral"
                  }
                  className="capitalize"
                >
                  {proposal.status}
                </Badge>
                {proposal.targetRole !== "any" && (
                  <Badge tone="outline" className="capitalize">
                    For {proposal.targetRole}s
                  </Badge>
                )}
                <span className="text-xs text-text-dim flex items-center gap-1">
                  <Clock size={11} /> Expires in {proposal.expiresIn}
                </span>
              </div>
              <h1 className="font-display text-2xl font-semibold">{proposal.title}</h1>
              {proposal.client && (
                <div className="mt-3 flex items-center gap-2">
                  <Avatar
                    name={proposal.client.name}
                    src={proposal.client.avatarUrl}
                    size="sm"
                  />
                  <div className="text-sm">
                    <div className="font-medium">{proposal.client.name}</div>
                    <div className="text-xs text-text-dim">{proposal.createdAgo}</div>
                  </div>
                </div>
              )}
            </div>
            <div className="text-right">
              <div className="text-xs text-text-muted">Budget</div>
              <div className="font-semibold">
                ₹{proposal.budgetMin.toLocaleString("en-IN")} – ₹
                {proposal.budgetMax.toLocaleString("en-IN")}
              </div>
            </div>
          </div>
        </CardHeader>
        <CardBody>
          <p className="text-sm whitespace-pre-wrap leading-relaxed">{proposal.brief}</p>
          {isOwner && proposal.status === "open" && (
            <div className="mt-4 pt-4 border-t border-border flex items-center justify-end">
              <Button
                variant="ghost"
                onClick={() =>
                  confirm("Cancel this brief? Replies will be closed.") &&
                  run("Cancel", () => cancelProposal(proposal.id))
                }
                disabled={pending}
              >
                Cancel brief
              </Button>
            </div>
          )}
        </CardBody>
      </Card>

      {err && (
        <div className="text-xs text-danger flex items-start gap-2">
          <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
        </div>
      )}

      {canRespond && (
        <ReplyForm
          proposalId={proposal.id}
          pending={pending}
          run={run}
        />
      )}

      <Card>
        <CardHeader>
          <h2 className="font-display text-xl font-semibold flex items-center gap-2">
            <Sparkles size={18} /> Proposals
            <span className="text-sm text-text-dim font-normal">
              ({proposal.replies.length})
            </span>
          </h2>
        </CardHeader>
        <CardBody>
          {proposal.replies.length === 0 ? (
            <div className="text-sm text-text-muted">No proposals yet.</div>
          ) : (
            <ul className="space-y-3">
              {proposal.replies.map((r) => (
                <li key={r.id} className="border border-border rounded-lg p-4">
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2">
                      {r.professional && (
                        <Avatar
                          name={r.professional.name}
                          src={r.professional.avatarUrl}
                          size="sm"
                        />
                      )}
                      <div>
                        <div className="text-sm font-medium">{r.professional?.name ?? "Professional"}</div>
                        <div className="text-[11px] text-text-dim">{r.submittedAgo}</div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-semibold">
                        {r.currency === "USD" ? "$" : "₹"}
                        {r.price.toLocaleString("en-IN")}
                      </div>
                      <div className="text-[11px] text-text-dim">in {r.timelineDays}d</div>
                    </div>
                  </div>
                  <p className="text-sm text-text-muted mt-3 whitespace-pre-wrap">{r.scope}</p>
                  {r.status !== "submitted" && (
                    <Badge tone={r.status === "accepted" ? "accent" : "neutral"} className="mt-2 capitalize">
                      {r.status}
                    </Badge>
                  )}
                  {isOwner && proposal.status === "open" && r.status === "submitted" && (
                    <div className="mt-3 flex items-center justify-end">
                      <Button
                        onClick={() =>
                          run("Award", async () => {
                            const { bookingId } = await awardProposal({
                              proposalId: proposal.id,
                              replyId: r.id,
                            });
                            router.push(`/bookings/${bookingId}`);
                          })
                        }
                        disabled={pending}
                      >
                        <CheckCircle2 size={14} /> Accept this proposal
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </PageGrid>
  );
}

function ReplyForm({
  proposalId,
  pending,
  run,
}: {
  proposalId: string;
  pending: boolean;
  run: (name: string, fn: () => Promise<unknown>) => void;
}) {
  const [scope, setScope] = useState("");
  const [price, setPrice] = useState(0);
  const [timelineDays, setTimelineDays] = useState(7);

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-xl font-semibold">Your response</h2>
      </CardHeader>
      <CardBody className="space-y-3">
        <Textarea
          rows={4}
          placeholder="Scope: what you'll do, what's out of scope, prerequisites…"
          value={scope}
          onChange={(e) => setScope(e.target.value)}
        />
        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Price (INR)</div>
            <Input
              type="number"
              value={price || ""}
              onChange={(e) => setPrice(Number(e.target.value))}
              placeholder="20000"
            />
          </label>
          <label className="block">
            <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Timeline (days)</div>
            <Input
              type="number"
              value={timelineDays || ""}
              onChange={(e) => setTimelineDays(Number(e.target.value))}
              placeholder="7"
            />
          </label>
        </div>
        <Button
          onClick={() =>
            run("Submit", () =>
              submitProposalReply({
                proposalId,
                scope,
                price,
                currency: "INR",
                timelineDays,
              })
            )
          }
          disabled={pending || scope.length < 20 || price <= 0 || timelineDays <= 0}
        >
          Submit proposal
        </Button>
      </CardBody>
    </Card>
  );
}
