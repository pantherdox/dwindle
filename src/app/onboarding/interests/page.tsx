"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Sparkles } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { seedInterestSectors } from "@/server/actions/search";

// Phase 10.7 — one-time onboarding sector pick. The Phase 10 PRD says the
// onboarding flow asks for 3 sectors of interest, which seeds the
// personalisation model (server/feed/rank.ts) so the user's *first* feed
// render is already tailored.
//
// The (app) layout redirects new users here when `interestSectors` is empty.
// "Skip for now" still seeds an empty array so the redirect doesn't loop.

const SECTORS = [
  "SaaS",
  "Fintech",
  "AI/ML",
  "ClimateTech",
  "DeepTech",
  "Consumer",
  "Healthcare",
  "B2B",
  "Marketplace",
  "DevTools",
  "Cybersecurity",
  "Web3",
];

const MIN_PICKS = 1;
const TARGET_PICKS = 3;
const MAX_PICKS = 6;

export default function OnboardingInterestsPage() {
  const router = useRouter();
  const [picked, setPicked] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  function toggle(s: string) {
    setPicked((prev) =>
      prev.includes(s)
        ? prev.filter((p) => p !== s)
        : prev.length >= MAX_PICKS
        ? prev
        : [...prev, s]
    );
  }

  function save(skip = false) {
    setErr(null);
    start(async () => {
      try {
        // Skip seeds a sentinel value so the redirect doesn't trigger
        // forever. The user can change interests later in settings.
        await seedInterestSectors({
          sectors: skip || picked.length === 0 ? ["general"] : picked,
        });
        router.push("/home");
      } catch (e) {
        setErr(e instanceof Error ? e.message : String(e));
      }
    });
  }

  return (
    <div className="min-h-screen bg-bg flex flex-col">
      <header className="px-8 py-6">
        <Logo size="md" />
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6">
        <div className="w-full max-w-3xl">
          <div className="inline-flex items-center gap-2 px-3 h-7 rounded-full border border-primary/30 bg-primary-soft text-primary text-[11px] font-mono">
            <Sparkles size={11} /> Personalise your feed
          </div>
          <h1 className="mt-4 font-display text-5xl md:text-6xl font-semibold leading-tight tracking-tight">
            Pick a few sectors
            <br />
            you care about.
          </h1>
          <p className="mt-4 text-text-muted text-sm">
            We&apos;ll bias your home feed, recommendations, and deal alerts toward these.
            Pick at least {MIN_PICKS}, ideally {TARGET_PICKS}. You can change them later.
          </p>

          <div className="mt-10 flex flex-wrap gap-2">
            {SECTORS.map((s) => {
              const active = picked.includes(s);
              return (
                <button
                  key={s}
                  onClick={() => toggle(s)}
                  className={cn(
                    "px-4 h-10 rounded-full text-sm border transition",
                    active
                      ? "border-primary bg-primary text-white"
                      : "border-border bg-surface text-text-muted hover:text-text hover:border-border-strong"
                  )}
                >
                  {s}
                </button>
              );
            })}
          </div>

          {err && <p className="mt-4 text-sm text-danger">{err}</p>}

          <div className="mt-12 flex items-center justify-between gap-3">
            <button
              onClick={() => save(true)}
              disabled={pending}
              className="text-xs font-mono text-text-dim hover:text-text"
            >
              Skip for now
            </button>
            <Button
              size="lg"
              disabled={pending || picked.length < MIN_PICKS}
              onClick={() => save(false)}
            >
              Continue <ArrowRight size={16} />
            </Button>
          </div>
        </div>
      </main>
    </div>
  );
}
