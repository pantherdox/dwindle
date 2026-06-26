"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus, Power, AlertTriangle } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  adminUpsertSource,
  adminToggleSource,
  adminCreateFundingEntry,
  adminDeleteFundingEntry,
  adminPromoteSpotlight,
  adminRevokeSpotlight,
} from "@/server/actions/news";

export type SourceRow = {
  id: string;
  name: string;
  url: string;
  category: string;
  geo: string;
  isActive: boolean;
  lastPolledAt: string | null;
  lastError: string | null;
};

export type TickerRow = {
  id: string;
  company: string;
  amount: string;
  round: string;
  geo: string;
  isManual: boolean;
  publishedAt: string;
};

export type SpotlightRow = {
  id: string;
  role: string;
  weekKey: string;
  blurb: string;
  name: string;
  startsAt: string;
  endsAt: string;
};

const CATS = ["funding", "policy", "deep-tech", "india", "global", "opinion"] as const;

export function NewsSourcesShell({
  sources,
  ticker,
  spotlights,
}: {
  sources: SourceRow[];
  ticker: TickerRow[];
  spotlights: SpotlightRow[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  // Source form state
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [cat, setCat] = useState<(typeof CATS)[number]>("global");
  const [geo, setGeo] = useState<"india" | "global">("global");

  // Ticker form state
  const [tCompany, setTCompany] = useState("");
  const [tAmount, setTAmount] = useState("");
  const [tRound, setTRound] = useState("");
  const [tGeo, setTGeo] = useState<"india" | "global">("global");
  const [tUrl, setTUrl] = useState("");

  // Spotlight form state
  const [spUserId, setSpUserId] = useState("");
  const [spRole, setSpRole] = useState<"founder" | "investor" | "lawyer" | "ca">("founder");
  const [spBlurb, setSpBlurb] = useState("");

  function submitSource() {
    setErr(null);
    start(async () => {
      try {
        await adminUpsertSource({ name: name.trim(), url: url.trim(), category: cat, geo, isActive: true });
        setName("");
        setUrl("");
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  function toggleSource(id: string, isActive: boolean) {
    start(async () => {
      await adminToggleSource({ id, isActive });
      router.refresh();
    });
  }

  function submitTicker() {
    setErr(null);
    start(async () => {
      try {
        await adminCreateFundingEntry({
          company: tCompany.trim(),
          amount: tAmount.trim() || undefined,
          round: tRound.trim() || undefined,
          geo: tGeo,
          sourceUrl: tUrl.trim() || undefined,
        });
        setTCompany("");
        setTAmount("");
        setTRound("");
        setTUrl("");
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  function delTicker(id: string) {
    start(async () => {
      await adminDeleteFundingEntry(id);
      router.refresh();
    });
  }

  function submitSpotlight() {
    setErr(null);
    start(async () => {
      try {
        await adminPromoteSpotlight({
          userId: spUserId.trim(),
          role: spRole,
          blurb: spBlurb.trim() || undefined,
        });
        setSpUserId("");
        setSpBlurb("");
        router.refresh();
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  function revokeSpotlight(id: string) {
    start(async () => {
      await adminRevokeSpotlight(id);
      router.refresh();
    });
  }

  return (
    <div className="space-y-6">
      {err && (
        <Card className="border-danger/40">
          <CardBody className="text-xs text-danger flex items-center gap-2">
            <AlertTriangle size={14} /> {err}
          </CardBody>
        </Card>
      )}

      <Card>
        <CardHeader>
          <h3 className="font-display text-lg font-semibold flex items-center gap-2">
            <Plus size={16} /> Add news source
          </h3>
        </CardHeader>
        <CardBody className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="TechCrunch" />
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://example.com/feed" />
          </div>
          <div className="grid sm:grid-cols-3 gap-3">
            <select
              value={cat}
              onChange={(e) => setCat(e.target.value as (typeof CATS)[number])}
              className="h-10 w-full rounded-lg border border-border bg-bg-elevated px-3 text-sm"
            >
              {CATS.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
            <select
              value={geo}
              onChange={(e) => setGeo(e.target.value as "india" | "global")}
              className="h-10 w-full rounded-lg border border-border bg-bg-elevated px-3 text-sm"
            >
              <option value="global">Global</option>
              <option value="india">India</option>
            </select>
            <Button onClick={submitSource} disabled={pending || !name.trim() || !url.trim()}>
              Add source
            </Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="font-display text-lg font-semibold">Sources</h3>
        </CardHeader>
        <CardBody>
          {sources.length === 0 ? (
            <p className="text-sm text-text-muted">No sources configured.</p>
          ) : (
            <ul className="divide-y divide-border -my-3">
              {sources.map((s) => (
                <li key={s.id} className="py-3 flex items-center gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{s.name}</div>
                    <div className="text-xs text-text-dim truncate">{s.url}</div>
                    <div className="text-[11px] text-text-dim mt-1 font-mono">
                      {s.category} · {s.geo}
                      {s.lastPolledAt && ` · polled ${new Date(s.lastPolledAt).toLocaleString()}`}
                      {s.lastError && ` · error: ${s.lastError}`}
                    </div>
                  </div>
                  <Badge tone={s.isActive ? "accent" : "neutral"}>
                    {s.isActive ? "Active" : "Disabled"}
                  </Badge>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => toggleSource(s.id, !s.isActive)}
                    disabled={pending}
                  >
                    <Power size={12} /> {s.isActive ? "Disable" : "Enable"}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="font-display text-lg font-semibold">Funding ticker — manual entry</h3>
        </CardHeader>
        <CardBody className="space-y-3">
          <div className="grid sm:grid-cols-4 gap-3">
            <Input value={tCompany} onChange={(e) => setTCompany(e.target.value)} placeholder="Company" />
            <Input value={tAmount} onChange={(e) => setTAmount(e.target.value)} placeholder="$5M" />
            <Input value={tRound} onChange={(e) => setTRound(e.target.value)} placeholder="Series A" />
            <select
              value={tGeo}
              onChange={(e) => setTGeo(e.target.value as "india" | "global")}
              className="h-10 w-full rounded-lg border border-border bg-bg-elevated px-3 text-sm"
            >
              <option value="global">Global</option>
              <option value="india">India</option>
            </select>
          </div>
          <Input value={tUrl} onChange={(e) => setTUrl(e.target.value)} placeholder="Press release URL (optional)" />
          <Button onClick={submitTicker} disabled={pending || !tCompany.trim()}>Add entry</Button>
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="font-display text-lg font-semibold">Recent ticker entries</h3>
        </CardHeader>
        <CardBody>
          {ticker.length === 0 ? (
            <p className="text-sm text-text-muted">No ticker entries.</p>
          ) : (
            <ul className="divide-y divide-border -my-3">
              {ticker.map((t) => (
                <li key={t.id} className="py-3 flex items-center gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{t.company}</div>
                    <div className="text-xs text-text-dim mt-0.5 font-mono">
                      {t.round} · {t.amount} · {t.geo}
                      {t.publishedAt && ` · ${new Date(t.publishedAt).toLocaleDateString()}`}
                    </div>
                  </div>
                  {t.isManual && <Badge tone="primary">manual</Badge>}
                  <Button size="sm" variant="ghost" onClick={() => delTicker(t.id)} disabled={pending}>
                    Delete
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="font-display text-lg font-semibold">Promote spotlight</h3>
        </CardHeader>
        <CardBody className="space-y-3">
          <p className="text-xs text-text-muted">
            One spotlight per role per week. Surfaced in the home feed for users who don't follow them yet.
          </p>
          <div className="grid sm:grid-cols-3 gap-3">
            <Input value={spUserId} onChange={(e) => setSpUserId(e.target.value)} placeholder="User ID" />
            <select
              value={spRole}
              onChange={(e) => setSpRole(e.target.value as typeof spRole)}
              className="h-10 w-full rounded-lg border border-border bg-bg-elevated px-3 text-sm"
            >
              <option value="founder">Founder</option>
              <option value="investor">Investor</option>
              <option value="lawyer">Lawyer</option>
              <option value="ca">CA</option>
            </select>
            <Button onClick={submitSpotlight} disabled={pending || !spUserId.trim()}>Promote</Button>
          </div>
          <Input value={spBlurb} onChange={(e) => setSpBlurb(e.target.value)} placeholder="Short blurb (optional)" />
        </CardBody>
      </Card>

      <Card>
        <CardHeader>
          <h3 className="font-display text-lg font-semibold">Active spotlights</h3>
        </CardHeader>
        <CardBody>
          {spotlights.length === 0 ? (
            <p className="text-sm text-text-muted">No spotlights.</p>
          ) : (
            <ul className="divide-y divide-border -my-3">
              {spotlights.map((s) => (
                <li key={s.id} className="py-3 flex items-center gap-3 flex-wrap">
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-medium truncate">{s.name}</div>
                    <div className="text-xs text-text-dim mt-0.5 font-mono">
                      {s.role} · {s.weekKey} · ends {new Date(s.endsAt).toLocaleDateString()}
                    </div>
                    {s.blurb && <div className="text-xs text-text-muted mt-1">{s.blurb}</div>}
                  </div>
                  <Button size="sm" variant="ghost" onClick={() => revokeSpotlight(s.id)} disabled={pending}>
                    Revoke
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
