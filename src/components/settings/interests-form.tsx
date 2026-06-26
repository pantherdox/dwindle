"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateNewsInterests } from "@/server/actions/news";

// Phase 8.6 — interests form. Sectors are free-text chips (the platform tag
// vocabulary is open; we don't want to gate user pinning on a curated list
// that doesn't exist yet). Geo is a tri-state toggle to match the design.
const SUGGESTED = [
  "FinTech",
  "DeepTech",
  "SaaS",
  "ClimateTech",
  "HealthTech",
  "AI/ML",
  "Consumer",
  "DevTools",
  "Cybersecurity",
  "Marketplace",
];

export function InterestsForm({
  initial,
}: {
  initial: { sectors: string[]; geo: "india" | "global" | "both" };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [sectors, setSectors] = useState<string[]>(initial.sectors);
  const [geo, setGeo] = useState<"india" | "global" | "both">(initial.geo);
  const [adding, setAdding] = useState("");
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function toggle(t: string) {
    setSaved(false);
    setSectors((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));
  }
  function addCustom() {
    const v = adding.trim();
    if (!v || sectors.includes(v) || sectors.length >= 20) return;
    setSectors((prev) => [...prev, v]);
    setAdding("");
  }

  function save() {
    setErr(null);
    setSaved(false);
    start(async () => {
      try {
        await updateNewsInterests({ sectors, geo });
        setSaved(true);
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="space-y-4">
          <div>
            <div className="text-xs uppercase tracking-wider text-text-dim mb-2">Geo</div>
            <div className="flex gap-2">
              {(["both", "india", "global"] as const).map((g) => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    setSaved(false);
                    setGeo(g);
                  }}
                  className={
                    "px-4 h-9 rounded-full text-sm transition " +
                    (geo === g
                      ? "bg-primary text-white"
                      : "border border-border text-text-muted hover:text-text hover:border-border-strong")
                  }
                >
                  {g === "both" ? "Both" : g === "india" ? "India" : "Global"}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs uppercase tracking-wider text-text-dim mb-2">Sectors</div>
            <div className="flex flex-wrap gap-2">
              {Array.from(new Set([...SUGGESTED, ...sectors])).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => toggle(t)}
                  className={
                    "px-3 h-8 rounded-lg text-xs border transition " +
                    (sectors.includes(t)
                      ? "border-primary bg-primary-soft text-primary"
                      : "border-border text-text-muted hover:text-text")
                  }
                >
                  {t}
                </button>
              ))}
            </div>
            <div className="mt-3 flex gap-2">
              <Input
                value={adding}
                onChange={(e) => setAdding(e.target.value)}
                placeholder="Add custom sector"
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addCustom();
                  }
                }}
              />
              <Button variant="secondary" onClick={addCustom} disabled={!adding.trim()}>
                Add
              </Button>
            </div>
            <p className="text-[11px] text-text-dim mt-2">
              Up to 20 sectors. Affects News page ordering next visit.
            </p>
          </div>

          {err && (
            <div className="text-xs text-danger flex items-center gap-2">
              <AlertTriangle size={14} /> {err}
            </div>
          )}
          <div className="flex items-center justify-between pt-2 border-t border-border">
            {saved ? (
              <span className="text-xs text-accent flex items-center gap-1">
                <Check size={14} /> Saved
              </span>
            ) : (
              <span />
            )}
            <Button onClick={save} disabled={pending}>
              Save preferences
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
