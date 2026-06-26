"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Bookmark, Share2, ShieldCheck, KeyRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ReportButton } from "@/components/community/report-button";
import { expressInterest, saveStartup } from "@/server/actions/startups";
import { requestDDAccess } from "@/server/actions/dd-room";

export function StartupActions({
  startupId,
  variant = "header",
}: {
  startupId: string;
  variant?: "header" | "cta";
}) {
  const [saved, setSaved] = useState(false);
  const [interested, setInterested] = useState(false);
  const [needsKyc, setNeedsKyc] = useState(false);
  const [ddRequested, setDdRequested] = useState(false);
  const [ddError, setDdError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const requestDD = () => {
    start(async () => {
      setDdError(null);
      try {
        await requestDDAccess({ startupId });
        setDdRequested(true);
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Failed";
        setDdError(
          msg === "VERIFICATION_REQUIRED"
            ? "Complete verification first"
            : msg === "OWN_STARTUP"
            ? "This is your own startup"
            : "Could not request access"
        );
      }
    });
  };

  const toggleSave = () => {
    start(async () => {
      try {
        const r = await saveStartup(startupId);
        setSaved(r.saved);
      } catch {
        // ignore
      }
    });
  };

  const expressing = () => {
    start(async () => {
      try {
        await expressInterest(startupId);
        setInterested(true);
        setNeedsKyc(false);
      } catch (e) {
        if (e instanceof Error && e.message === "KYC_REQUIRED") {
          setNeedsKyc(true);
        }
      }
    });
  };

  if (variant === "cta") {
    if (needsKyc) {
      return (
        <Link
          href="/settings/verification"
          className="w-full mt-4 inline-flex items-center justify-center gap-2 rounded-lg border border-primary/40 bg-primary-soft/40 text-primary px-4 py-2 text-sm font-medium hover:bg-primary-soft/60 transition"
        >
          <ShieldCheck size={14} /> Complete KYC to express interest
        </Link>
      );
    }
    return (
      <Button
        onClick={expressing}
        disabled={pending || interested}
        className="w-full mt-4 bg-white text-bg hover:bg-white/90"
      >
        {interested ? "Interest expressed ✓" : pending ? "Saving…" : "I'm Interested"}
      </Button>
    );
  }

  return (
    <div className="flex items-center gap-2 pt-4 flex-wrap">
      <Button variant="outline" size="md" onClick={toggleSave} disabled={pending}>
        <Bookmark size={16} /> {saved ? "Saved" : "Save"}
      </Button>
      <Button
        variant="outline"
        size="md"
        onClick={requestDD}
        disabled={pending || ddRequested}
        title={ddError ?? undefined}
      >
        <KeyRound size={16} />{" "}
        {ddRequested ? "Access requested" : ddError ?? "Request DD access"}
      </Button>
      <Button variant="outline" size="md" className="px-3" aria-label="Share">
        <Share2 size={16} />
      </Button>
      <ReportButton targetType="startup" targetId={startupId} label="" variant="outline" />
    </div>
  );
}
