"use client";
import { useState, useTransition } from "react";
import { Check, Circle, RefreshCcw, Paperclip, Plus } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { VerifiedBadge } from "@/components/ui/verified";
import {
  addMilestone,
  updateMilestone,
  attachMilestoneProof,
} from "@/server/actions/my-startup";

export type MilestoneDTO = {
  id: string;
  title: string;
  description: string;
  status: "planned" | "in-progress" | "achieved";
  targetDate: string | null;
  achievedAt: string | null;
  verifiedByInvestors: number;
  proofUrl?: string;
};

export function MilestoneTimeline({ milestones }: { milestones: MilestoneDTO[] }) {
  const [list, setList] = useState(milestones);
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [pending, start] = useTransition();

  const create = () => {
    if (!title.trim()) return;
    start(async () => {
      try {
        await addMilestone({
          title: title.trim(),
          description: description.trim() || undefined,
          targetDate: targetDate ? new Date(targetDate).toISOString() : undefined,
        });
        setList((prev) => [
          ...prev,
          {
            id: crypto.randomUUID(),
            title: title.trim(),
            description: description.trim(),
            status: "planned",
            targetDate: targetDate ? new Date(targetDate).toISOString() : null,
            achievedAt: null,
            verifiedByInvestors: 0,
          },
        ]);
        setTitle("");
        setDescription("");
        setTargetDate("");
        setAdding(false);
      } catch {
        // ignore
      }
    });
  };

  const advance = (m: MilestoneDTO) => {
    const next: MilestoneDTO["status"] =
      m.status === "planned" ? "in-progress" : m.status === "in-progress" ? "achieved" : "achieved";
    start(async () => {
      try {
        await updateMilestone({ id: m.id, patch: { status: next } });
        setList((prev) =>
          prev.map((x) =>
            x.id === m.id
              ? { ...x, status: next, achievedAt: next === "achieved" ? new Date().toISOString() : x.achievedAt }
              : x
          )
        );
      } catch {
        // ignore
      }
    });
  };

  const attach = (m: MilestoneDTO) => {
    const url = window.prompt("Paste a public URL for the proof (receipt, contract, screenshot):");
    if (!url) return;
    start(async () => {
      try {
        await attachMilestoneProof({ id: m.id, fileUrl: url });
        setList((prev) =>
          prev.map((x) =>
            x.id === m.id ? { ...x, proofUrl: url, status: "achieved" } : x
          )
        );
      } catch {
        // ignore
      }
    });
  };

  return (
    <>
      <div className="flex items-center gap-2">
        <Button variant="primary" onClick={() => setAdding((v) => !v)} disabled={pending}>
          <Plus size={14} /> {adding ? "Cancel" : "Add Milestone"}
        </Button>
      </div>

      {adding && (
        <Card className="p-4 space-y-3">
          <Input
            placeholder="Milestone title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />
          <Input
            placeholder="Description (optional)"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <Input
            type="date"
            value={targetDate}
            onChange={(e) => setTargetDate(e.target.value)}
          />
          <Button onClick={create} disabled={pending || !title.trim()}>
            {pending ? "Saving…" : "Save milestone"}
          </Button>
        </Card>
      )}

      <div className="relative pt-8 pl-6">
        <div className="absolute left-9 top-8 bottom-0 w-px bg-border" />
        {list.length === 0 ? (
          <Card className="ml-12 p-6 text-sm text-text-muted">
            No milestones yet — add your first to start tracking progress.
          </Card>
        ) : (
          <ul className="space-y-6">
            {list.map((m) => (
              <li key={m.id} className="relative">
                <div
                  className={
                    m.status === "achieved"
                      ? "absolute -left-0.5 top-4 h-7 w-7 rounded-full bg-primary text-white flex items-center justify-center"
                      : m.status === "in-progress"
                      ? "absolute -left-0.5 top-4 h-7 w-7 rounded-full bg-accent/20 border-2 border-accent text-accent flex items-center justify-center"
                      : "absolute -left-0.5 top-4 h-7 w-7 rounded-full bg-bg-elevated border border-border-strong text-text-dim flex items-center justify-center"
                  }
                >
                  {m.status === "achieved" ? (
                    <Check size={14} />
                  ) : m.status === "in-progress" ? (
                    <RefreshCcw size={12} />
                  ) : (
                    <Circle size={10} />
                  )}
                </div>

                <Card
                  className={
                    m.status === "in-progress"
                      ? "ml-12 border-l-2 border-l-accent"
                      : m.status === "planned"
                      ? "ml-12 opacity-80"
                      : "ml-12"
                  }
                >
                  <div className="p-5">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h3 className="font-semibold">{m.title}</h3>
                        <div className="text-xs font-mono mt-1 text-text-muted">
                          {m.status === "achieved" && m.achievedAt
                            ? `Achieved ${new Date(m.achievedAt).toLocaleDateString()}`
                            : m.status === "in-progress"
                            ? "In Progress"
                            : "Planned"}
                        </div>
                      </div>
                      {m.targetDate && (
                        <Badge tone="outline" className="font-mono">
                          Target: {new Date(m.targetDate).toLocaleDateString()}
                        </Badge>
                      )}
                    </div>
                    {m.description && (
                      <p className="mt-3 text-sm text-text-muted leading-relaxed">{m.description}</p>
                    )}

                    {m.status === "achieved" ? (
                      <div className="mt-4 pt-4 border-t border-border flex items-center justify-between text-sm">
                        <span className="inline-flex items-center gap-2 text-text-muted">
                          Verified by {m.verifiedByInvestors} investors <VerifiedBadge size={14} />
                        </span>
                        {m.proofUrl && (
                          <a
                            href={m.proofUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-primary hover:underline inline-flex items-center gap-1"
                          >
                            View Proof →
                          </a>
                        )}
                      </div>
                    ) : (
                      <div className="mt-4 flex items-center gap-3">
                        <Button variant="accent" size="sm" onClick={() => attach(m)} disabled={pending}>
                          <Paperclip size={12} /> Attach Proof
                        </Button>
                        <Button variant="outline" size="sm" onClick={() => advance(m)} disabled={pending}>
                          {m.status === "planned" ? "Start working" : "Mark achieved"}
                        </Button>
                      </div>
                    )}
                  </div>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
