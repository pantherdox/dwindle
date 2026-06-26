"use client";
import { useState, useTransition } from "react";
import { Mail, Check } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { updateNewsletterPref } from "@/server/actions/news";

// Phase 8.5 — newsletter opt-in/out. Lives on /settings/notifications so all
// communication prefs are in one place. Frequency is fixed to "weekly" per
// the PRD; toggling off sets frequency=off and stamps unsubscribedAt.
export function NewsletterToggle({ initial }: { initial: { enabled: boolean; email: string } }) {
  const [enabled, setEnabled] = useState(initial.enabled);
  const [pending, start] = useTransition();
  const [saved, setSaved] = useState(false);

  function toggle() {
    setSaved(false);
    const next = !enabled;
    setEnabled(next);
    start(async () => {
      try {
        await updateNewsletterPref({ enabled: next });
        setSaved(true);
        setTimeout(() => setSaved(false), 1800);
      } catch {
        setEnabled(!next);
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-semibold flex items-center gap-2">
          <Mail size={16} /> Weekly digest
        </h2>
        <p className="text-xs text-text-muted mt-1">
          Top 5 funding rounds, 1 editorial, 3 trending threads, 2 spotlight startups. Sent Mondays.
        </p>
      </CardHeader>
      <CardBody>
        <label className="flex items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-medium">Send to {initial.email || "your email"}</div>
            <div className="text-xs text-text-muted">
              {enabled ? "Subscribed." : "Not subscribed."} You can unsubscribe in one click from any email.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={enabled}
            disabled={pending || !initial.email}
            onClick={toggle}
            className={
              "relative inline-flex h-6 w-11 items-center rounded-full transition-colors " +
              (enabled ? "bg-primary" : "bg-surface-2")
            }
          >
            <span
              className={
                "inline-block h-5 w-5 transform rounded-full bg-white transition-transform " +
                (enabled ? "translate-x-5" : "translate-x-1")
              }
            />
          </button>
        </label>
        {saved && (
          <div className="mt-3 text-xs text-accent flex items-center gap-1">
            <Check size={12} /> Saved
          </div>
        )}
      </CardBody>
    </Card>
  );
}
