import Link from "next/link";
import { TrendingUp, ArrowRight, FileText } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { FundingMarquee } from "@/components/news/funding-marquee";
import {
  listNews,
  getFeaturedNews,
  getEditorial,
  listFundingTicker,
  getWeeklyFunding,
} from "@/server/actions/news";

const FILTERS = ["All", "Funding", "Policy", "Deep Tech", "India", "Global", "Opinion"] as const;
const CATEGORY_MAP: Record<(typeof FILTERS)[number], Parameters<typeof listNews>[0]["category"]> = {
  All: undefined,
  Funding: "funding",
  Policy: "policy",
  "Deep Tech": "deep-tech",
  India: "india",
  Global: "global",
  Opinion: "opinion",
};

const GEOS = ["Both", "India", "Global"] as const;
const GEO_MAP: Record<(typeof GEOS)[number], "both" | "india" | "global"> = {
  Both: "both",
  India: "india",
  Global: "global",
};

type SP = Record<string, string | string[] | undefined>;

export default async function NewsPage({ searchParams }: { searchParams: Promise<SP> }) {
  const sp = await searchParams;
  const f = Array.isArray(sp.f) ? sp.f[0] : sp.f;
  const g = Array.isArray(sp.g) ? sp.g[0] : sp.g;
  const activeFilter = (FILTERS as readonly string[]).includes(f ?? "")
    ? (f as (typeof FILTERS)[number])
    : "All";
  const activeGeo = (GEOS as readonly string[]).includes(g ?? "")
    ? (g as (typeof GEOS)[number])
    : "Both";
  const category = CATEGORY_MAP[activeFilter];
  const geo = GEO_MAP[activeGeo];

  const [stories, featured, editorial, ticker, weekly] = await Promise.all([
    listNews({ category, geo, limit: 12 }),
    getFeaturedNews(),
    getEditorial(),
    listFundingTicker(10),
    getWeeklyFunding(5),
  ]);

  const qs = (next: Partial<{ f: string; g: string }>) => {
    const params = new URLSearchParams();
    const filterVal = next.f ?? (activeFilter === "All" ? "" : activeFilter);
    const geoVal = next.g ?? (activeGeo === "Both" ? "" : activeGeo);
    if (filterVal) params.set("f", filterVal);
    if (geoVal) params.set("g", geoVal);
    const str = params.toString();
    return str ? `/news?${str}` : "/news";
  };

  return (
    <PageGrid
      rightRail={
        <>
          <Card className="p-5">
            <div className="flex items-center gap-2 mb-4">
              <TrendingUp size={16} className="text-accent" />
              <h3 className="font-display text-base font-semibold">This Week in Funding</h3>
            </div>
            {weekly.length === 0 ? (
              <p className="text-sm text-text-dim">No funding entries yet.</p>
            ) : (
              <ul className="space-y-4">
                {weekly.map((w) => (
                  <li key={w.rank} className="flex items-center gap-3">
                    <span className="font-mono text-xs text-text-dim">{w.rank}</span>
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-medium truncate">{w.name}</div>
                      <div className="text-[11px] text-text-dim truncate">{w.sub}</div>
                    </div>
                    <span className="font-mono text-sm text-accent">{w.amount}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          {editorial && (
            <Card className="p-5">
              <Badge tone="primary" className="font-mono uppercase tracking-widest text-[10px]">
                Editorial
              </Badge>
              <h3 className="mt-3 font-display text-xl font-semibold leading-tight">
                {editorial.title}
              </h3>
              <p className="mt-3 text-sm text-text-muted leading-relaxed">{editorial.body}</p>
              {editorial.slug && (
                <Link
                  href={`/news/editorial/${editorial.slug}`}
                  className="mt-4 text-sm text-primary inline-flex items-center gap-1"
                >
                  Read the Insight <ArrowRight size={14} />
                </Link>
              )}
            </Card>
          )}
        </>
      }
    >
      <FundingMarquee initial={ticker} />

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2 flex-wrap">
          {FILTERS.map((f) => (
            <Link
              key={f}
              href={qs({ f: f === "All" ? "" : f })}
              className={
                f === activeFilter
                  ? "px-4 h-9 rounded-full bg-primary text-white text-sm font-medium inline-flex items-center"
                  : "px-4 h-9 rounded-full border border-border text-sm text-text-muted hover:text-text hover:border-border-strong inline-flex items-center"
              }
            >
              {f}
            </Link>
          ))}
        </div>
        <div className="flex items-center gap-1 rounded-full bg-surface-2 p-1">
          {GEOS.map((g) => (
            <Link
              key={g}
              href={qs({ g: g === "Both" ? "" : g })}
              className={
                g === activeGeo
                  ? "px-3 h-7 rounded-full bg-primary text-white text-xs font-mono uppercase inline-flex items-center"
                  : "px-3 h-7 rounded-full text-xs font-mono uppercase text-text-muted hover:text-text inline-flex items-center"
              }
            >
              {g}
            </Link>
          ))}
        </div>
      </div>

      {featured && (
        <Card className="overflow-hidden">
          <div className="h-72 bg-gradient-to-r from-violet-700/40 via-indigo-700/30 to-cyan-700/30 relative">
            <div className="absolute inset-0 bg-[linear-gradient(to_top,rgba(10,14,26,0.9),transparent)]" />
            <div className="absolute bottom-4 left-5">
              <Badge tone="info" className="font-mono">
                {featured.category}
              </Badge>
            </div>
          </div>
          <div className="p-6">
            <h2 className="font-display text-3xl font-semibold leading-tight">{featured.title}</h2>
            <p className="mt-3 text-text-muted">{featured.summary}</p>
            <div className="mt-4 flex items-center gap-2 text-xs text-text-dim font-mono">
              <FileText size={12} /> {featured.author} <span>•</span> {featured.ago} <span>•</span>{" "}
              {featured.read}
            </div>
          </div>
        </Card>
      )}

      {stories.length === 0 ? (
        <Card className="p-10 text-center text-text-muted">
          No news yet — run <code className="font-mono">npm run seed:news</code> to populate.
        </Card>
      ) : (
        <div className="space-y-3">
          {stories.map((s) => (
            <Card key={s.id} className="p-4 flex gap-4">
              <div className={`h-24 w-32 shrink-0 rounded-xl bg-gradient-to-br ${s.tone}`} />
              <div className="flex-1 min-w-0">
                {s.sourceUrl ? (
                  <a
                    href={s.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold leading-snug hover:text-primary"
                  >
                    {s.title}
                  </a>
                ) : (
                  <h3 className="font-semibold leading-snug">{s.title}</h3>
                )}
                <p className="text-sm text-text-muted mt-1 line-clamp-2">{s.summary}</p>
                <div className="mt-2 flex items-center gap-2 text-xs">
                  <Badge tone="primary" className="font-mono">
                    {s.tag}
                  </Badge>
                  <span className="text-text-dim font-mono">{s.source}</span>
                  <span className="text-text-dim font-mono">{s.ago}</span>
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
    </PageGrid>
  );
}
