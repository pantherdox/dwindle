import Link from "next/link";
import { redirect } from "next/navigation";
import { Building2, MessageSquare, User as UserIcon, Hash, Newspaper } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { globalSearch } from "@/server/search/global";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, key: string) {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

const KIND_TITLE = {
  startup: "Startups",
  person: "People",
  post: "Posts",
  thread: "Threads",
  news: "News",
} as const;

const KIND_ICON = {
  startup: Building2,
  person: UserIcon,
  post: MessageSquare,
  thread: Hash,
  news: Newspaper,
};

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const sp = await searchParams;
  const q = (pickStr(sp, "q") ?? "").trim().slice(0, 100);

  if (!q) {
    return (
      <PageGrid>
        <h1 className="font-display text-3xl font-semibold">Search</h1>
        <p className="text-text-muted text-sm">
          Type in the bar above to find startups, investors, posts, threads, and news.
        </p>
      </PageGrid>
    );
  }

  await connectDB();
  const result = await globalSearch({
    q,
    role: session.user.role,
    perGroup: 20,
  });

  return (
    <PageGrid>
      <header className="flex items-baseline justify-between gap-4">
        <h1 className="font-display text-3xl font-semibold">
          Results for <span className="font-mono text-primary">&ldquo;{q}&rdquo;</span>
        </h1>
        <div className="text-xs font-mono text-text-dim">
          {result.total} hit{result.total === 1 ? "" : "s"} · {result.tookMs}ms
        </div>
      </header>

      {result.total === 0 ? (
        <Card className="p-10 text-center">
          <p className="text-text-muted">No matches yet — try a broader term.</p>
          {result.suggestions.length > 0 && (
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              {result.suggestions.map((s) => (
                <Link
                  key={s}
                  href={`/search?q=${encodeURIComponent(s)}`}
                  className="px-3 h-8 inline-flex items-center rounded-lg border border-border text-sm hover:border-primary/40"
                >
                  {s}
                </Link>
              ))}
            </div>
          )}
        </Card>
      ) : (
        (Object.keys(result.groups) as (keyof typeof KIND_TITLE)[])
          .filter((k) => result.groups[k].length > 0)
          .map((kind) => {
            const Icon = KIND_ICON[kind];
            return (
              <section key={kind} className="space-y-3">
                <div className="flex items-center gap-2">
                  <Icon size={14} className="text-text-muted" />
                  <h2 className="font-display text-lg font-semibold">{KIND_TITLE[kind]}</h2>
                  <Badge tone="neutral">{result.groups[kind].length}</Badge>
                </div>
                <div className="grid md:grid-cols-2 gap-3">
                  {result.groups[kind].map((hit) => (
                    <Link key={`${kind}:${hit.id}`} href={hit.href}>
                      <Card className="p-4 hover:border-border-strong transition cursor-pointer h-full">
                        <div className="font-medium text-sm flex items-center gap-1.5">
                          {hit.title}
                          {hit.fresh && (
                            <span className="text-[9px] font-mono tracking-widest text-accent border border-accent/30 rounded px-1">
                              NEW
                            </span>
                          )}
                        </div>
                        {hit.subtitle && (
                          <div className="text-xs text-text-dim mt-1">{hit.subtitle}</div>
                        )}
                      </Card>
                    </Link>
                  ))}
                </div>
              </section>
            );
          })
      )}
    </PageGrid>
  );
}
