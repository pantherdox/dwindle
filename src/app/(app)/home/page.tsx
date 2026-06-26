import Link from "next/link";
import { redirect } from "next/navigation";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { FeedComposer } from "@/components/feed/composer";
import { PostCard } from "@/components/feed/post-card";
import { SpotlightCard } from "@/components/feed/spotlight-card";
import { TrendingRail } from "@/components/feed/trending";
import { InvestorHome } from "@/components/home/investor-home";
import { VerificationBanner } from "@/components/home/verification-banner";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { News } from "@/models/News";
import { Thread } from "@/models/Community";
import { getFeedPosts } from "@/server/actions/posts";
import { getActiveSpotlights } from "@/server/actions/news";
import { toId } from "@/server/actions/_util";
import type { Role, VerificationStatus } from "@/lib/types";

export default async function HomePage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const me = await User.findById(session.user.id)
    .select("name avatarUrl role verification")
    .lean<{
      name?: string;
      avatarUrl?: string;
      role?: Role;
      verification?: { status?: VerificationStatus };
    }>();
  if (!me) redirect("/login");

  if (me.role === "investor") return <InvestorHome />;

  const [{ posts }, spotlights] = await Promise.all([
    getFeedPosts({ limit: 15 }),
    getActiveSpotlights(),
  ]);
  const vStatus = me.verification?.status ?? "none";

  // Filter out spotlights of the viewer themselves (don't surface a member to
  // their own feed). The "don't follow them yet" semantic is approximated
  // here — full follow-graph join would land with Phase 9.
  const myId = session.user.id;
  const visibleSpotlights = spotlights.filter((s) => s.userId !== myId);

  // Phase 10.8 — curated fallback when the personalised feed has nothing yet:
  // surface recent News + trending Threads so the home isn't a dead end on a
  // fresh account.
  const fallback =
    posts.length === 0 && visibleSpotlights.length === 0
      ? await fetchCuratedFallback()
      : null;

  return (
    <PageGrid rightRail={<TrendingRail role={me.role} />}>
      {me.role !== "admin" && <VerificationBanner status={vStatus} />}
      <FeedComposer user={{ name: me.name ?? "You", avatarUrl: me.avatarUrl }} />
      {fallback ? (
        <CuratedFallback {...fallback} />
      ) : posts.length === 0 && visibleSpotlights.length === 0 ? (
        <p className="text-sm text-text-muted px-2">No posts yet — be the first to share.</p>
      ) : (
        interleave(posts, visibleSpotlights)
      )}
    </PageGrid>
  );
}

async function fetchCuratedFallback() {
  const [news, threads] = await Promise.all([
    News.find({})
      .sort({ publishedAt: -1 })
      .limit(4)
      .lean<{ _id: unknown; title?: string; source?: string; sourceUrl?: string }[]>(),
    Thread.find({ removed: { $ne: true }, queued: { $ne: true } })
      .sort({ hotRank: -1 })
      .limit(4)
      .lean<{ _id: unknown; title?: string; board?: string; commentsCount?: number }[]>(),
  ]);
  return {
    news: news.map((n) => ({
      id: toId(n._id),
      title: n.title ?? "Article",
      source: n.source ?? "",
      url: n.sourceUrl ?? "/news",
    })),
    threads: threads.map((t) => ({
      id: toId(t._id),
      title: t.title ?? "Thread",
      board: t.board ?? "",
      comments: t.commentsCount ?? 0,
    })),
  };
}

function CuratedFallback({
  news,
  threads,
}: {
  news: { id: string; title: string; source: string; url: string }[];
  threads: { id: string; title: string; board: string; comments: number }[];
}) {
  return (
    <Card className="p-5">
      <div>
        <h3 className="font-display text-base font-semibold">Your feed is warming up</h3>
        <p className="text-sm text-text-muted mt-1">
          Follow a few founders and pin some sectors and we&apos;ll fill this in for you.
          In the meantime, here&apos;s what&apos;s moving across the ecosystem.
        </p>
      </div>

      {news.length > 0 && (
        <section className="mt-5">
          <h4 className="text-[10px] font-mono tracking-widest uppercase text-text-dim mb-2">
            Latest news
          </h4>
          <ul className="space-y-2">
            {news.map((n) => (
              <li key={n.id}>
                <a href={n.url} className="text-sm hover:opacity-90 line-clamp-1">
                  {n.title}
                </a>
                <div className="text-[11px] text-text-dim">{n.source}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {threads.length > 0 && (
        <section className="mt-5">
          <h4 className="text-[10px] font-mono tracking-widest uppercase text-text-dim mb-2">
            Trending threads
          </h4>
          <ul className="space-y-2">
            {threads.map((t) => (
              <li key={t.id}>
                <Link
                  href={`/community/${t.board}/${t.id}`}
                  className="text-sm hover:opacity-90 line-clamp-1"
                >
                  {t.title}
                </Link>
                <div className="text-[11px] text-text-dim">
                  {t.board} · {t.comments} comment{t.comments === 1 ? "" : "s"}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </Card>
  );
}

// Insert each spotlight after positions [2, 6, …] so they get prime feed real
// estate without dominating it.
function interleave(
  posts: Awaited<ReturnType<typeof getFeedPosts>>["posts"],
  spotlights: Awaited<ReturnType<typeof getActiveSpotlights>>
) {
  const out: React.ReactNode[] = [];
  let s = 0;
  posts.forEach((p, i) => {
    out.push(<PostCard key={p.id} post={p} />);
    if (s < spotlights.length && (i === 1 || (i > 1 && (i - 1) % 4 === 0))) {
      const sp = spotlights[s++];
      out.push(<SpotlightCard key={sp.id} spotlight={sp} />);
    }
  });
  while (s < spotlights.length) {
    const sp = spotlights[s++];
    out.push(<SpotlightCard key={sp.id} spotlight={sp} />);
  }
  return out;
}
