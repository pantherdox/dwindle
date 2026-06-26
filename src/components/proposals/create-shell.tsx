"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, AlertTriangle } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { createProposal } from "@/server/actions/proposals";

export function ProposalCreateShell() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    title: "",
    brief: "",
    category: "",
    budgetMin: 0,
    budgetMax: 0,
    currency: "INR" as "INR" | "USD",
    targetRole: "any" as "lawyer" | "ca" | "any",
  });

  function submit() {
    setErr(null);
    if (draft.title.length < 4 || draft.brief.length < 20) {
      setErr("Add a clear title (4+ chars) and a brief (20+ chars).");
      return;
    }
    start(async () => {
      try {
        const { id } = await createProposal({
          title: draft.title,
          brief: draft.brief,
          category: draft.category || undefined,
          budgetMin: draft.budgetMin || undefined,
          budgetMax: draft.budgetMax || undefined,
          currency: draft.currency,
          targetRole: draft.targetRole,
        });
        router.push(`/proposals/${id}`);
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  return (
    <PageGrid>
      <Card>
        <CardHeader>
          <h1 className="font-display text-2xl font-semibold">Post a brief</h1>
          <p className="text-sm text-text-muted mt-1">
            Describe what you need. Eligible professionals will respond with scope, price, and timeline.
          </p>
        </CardHeader>
        <CardBody className="space-y-4">
          <Field label="Title">
            <Input
              value={draft.title}
              onChange={(e) => setDraft({ ...draft, title: e.target.value })}
              placeholder="Need a Series A term sheet review"
            />
          </Field>
          <Field label="Brief">
            <Textarea
              rows={6}
              value={draft.brief}
              onChange={(e) => setDraft({ ...draft, brief: e.target.value })}
              placeholder="Context, stage, what's already in place, ideal timeline…"
            />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Looking for">
              <div className="inline-flex rounded-lg border border-border bg-surface p-1 w-full">
                {(["any", "lawyer", "ca"] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setDraft({ ...draft, targetRole: r })}
                    className={cn(
                      "flex-1 h-8 text-xs rounded-md capitalize transition",
                      draft.targetRole === r
                        ? "bg-bg-elevated text-text"
                        : "text-text-muted hover:text-text"
                    )}
                  >
                    {r === "any" ? "Any" : r === "lawyer" ? "Lawyer" : "CA"}
                  </button>
                ))}
              </div>
            </Field>
            <Field label="Category">
              <Input
                value={draft.category}
                onChange={(e) => setDraft({ ...draft, category: e.target.value })}
                placeholder="term sheet, compliance, tax…"
              />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Budget min (INR)">
              <Input
                type="number"
                value={draft.budgetMin || ""}
                onChange={(e) => setDraft({ ...draft, budgetMin: Number(e.target.value) })}
                placeholder="10000"
              />
            </Field>
            <Field label="Budget max (INR)">
              <Input
                type="number"
                value={draft.budgetMax || ""}
                onChange={(e) => setDraft({ ...draft, budgetMax: Number(e.target.value) })}
                placeholder="40000"
              />
            </Field>
          </div>
          {err && (
            <div className="text-xs text-danger flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" />
              {err}
            </div>
          )}
          <p className="text-[11px] text-text-dim">
            Briefs auto-expire after 7 days. You can pick a proposal at any time during that window.
          </p>
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
            <Button variant="ghost" onClick={() => router.back()}>Cancel</Button>
            <Button onClick={submit} disabled={pending}>
              <Save size={14} /> Post brief
            </Button>
          </div>
        </CardBody>
      </Card>
    </PageGrid>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">{label}</div>
      {children}
    </label>
  );
}
