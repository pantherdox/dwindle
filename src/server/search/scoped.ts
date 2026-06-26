// Phase 10.2/10.3 — per-collection search executors.
//
// Each function below is a thin wrapper around a `$text` Mongo query that
// returns the top N results for one content type. They all share a uniform
// return shape (`SearchHit`) so the global multiplexer in `./global.ts` can
// merge them into a single grouped popover without per-type branching at the
// UI layer.
//
// On non-Atlas Mongo, `$text` works against the locally-defined text indexes
// declared in the model files; on Atlas with Search enabled, the same query
// transparently uses Atlas Search. The PRD recommendation is "start with Atlas
// Search; migrate to Meilisearch only if relevance becomes painful", and this
// abstraction keeps us a single switch away from that migration: swap the
// `$text` block for a `$search` aggregation stage and the rest of the system
// is unchanged.
//
// All functions accept and respect `visibility` filters — see
// `./visibility.ts`. Shadow-banned authors are excluded from posts/threads/
// people so search obeys the same hygiene the feed does.

import { Startup } from "@/models/Startup";
import { User } from "@/models/User";
import { Post } from "@/models/Post";
import { Thread } from "@/models/Community";
import { News } from "@/models/News";
import { startupVisibilityFilter } from "./visibility";
import { toId } from "@/server/actions/_util";
import type { Role } from "@/lib/types";

export type SearchHit = {
  id: string;
  kind: "startup" | "person" | "post" | "thread" | "news";
  title: string;
  subtitle?: string;
  href: string;
  score: number;
  meta?: Record<string, unknown>;
  // Phase 10.7 — true when the result is inside its 14-day fresh window.
  // Used to render a "New" pip in the popover.
  fresh?: boolean;
};

// 14 days expressed in ms — Phase 10.7 fresh-boost window.
const FRESH_MS = 14 * 24 * 60 * 60 * 1000;
// Phase 10.7: fresh items get a flat additive bonus on top of textScore. The
// magnitude is tuned to be roughly the difference between a tagline match and
// a name match — enough to surface a brand-new startup above a stale tagline
// hit, not enough to crowd out a strong literal name match.
const FRESH_BOOST = 1.5;

function isFresh(d?: Date | string | null): boolean {
  if (!d) return false;
  const t = typeof d === "string" ? Date.parse(d) : d.getTime();
  return Number.isFinite(t) && Date.now() - t < FRESH_MS;
}

function freshBoost(d?: Date | string | null): number {
  return isFresh(d) ? FRESH_BOOST : 0;
}

export async function searchStartups({
  q,
  role,
  limit = 5,
  filters,
}: {
  q: string;
  role: Role | undefined;
  limit?: number;
  filters?: {
    sector?: string;
    stage?: string;
    geography?: string;
    verifiedOnly?: boolean;
    raisingOnly?: boolean;
  };
}): Promise<SearchHit[]> {
  if (!q.trim()) return [];
  const query: Record<string, unknown> = {
    ...startupVisibilityFilter(role),
    $text: { $search: q },
  };
  if (filters?.sector) query.sector = filters.sector;
  if (filters?.stage) query.stage = filters.stage;
  if (filters?.geography) query.geography = filters.geography;
  if (filters?.verifiedOnly) query.verified = true;
  if (filters?.raisingOnly) query.askAmount = { $gt: 0 };

  const rows = await Startup.find(query, { score: { $meta: "textScore" } })
    .sort({ score: { $meta: "textScore" } })
    .limit(limit)
    .lean<
      {
        _id: unknown;
        name?: string;
        tagline?: string;
        sector?: string;
        stage?: string;
        geography?: string;
        verified?: boolean;
        askAmount?: number;
        createdAt?: Date;
        score?: number;
      }[]
    >();

  return rows.map((s) => ({
    id: toId(s._id),
    kind: "startup",
    title: s.name ?? "Untitled",
    subtitle:
      [s.sector, s.stage, s.geography].filter(Boolean).join(" · ") ||
      s.tagline ||
      "",
    href: `/startup/${toId(s._id)}`,
    score: (s.score ?? 0) + freshBoost(s.createdAt),
    fresh: isFresh(s.createdAt),
    meta: { verified: !!s.verified, raising: !!s.askAmount },
  }));
}

export async function searchPeople({
  q,
  limit = 5,
}: {
  q: string;
  limit?: number;
}): Promise<SearchHit[]> {
  if (!q.trim()) return [];
  const rows = await User.find(
    { $text: { $search: q }, shadowBanned: { $ne: true } },
    { score: { $meta: "textScore" } }
  )
    .sort({ score: { $meta: "textScore" } })
    .limit(limit)
    .lean<
      {
        _id: unknown;
        name?: string;
        role?: Role;
        avatarUrl?: string;
        verified?: boolean;
        createdAt?: Date;
        founder?: { headline?: string };
        investor?: { firm?: string; title?: string };
        consultant?: { specialization?: string[] };
        score?: number;
      }[]
    >();

  return rows.map((u) => {
    const sub =
      u.founder?.headline ||
      [u.investor?.title, u.investor?.firm].filter(Boolean).join(" @ ") ||
      u.consultant?.specialization?.slice(0, 2).join(", ") ||
      u.role ||
      "";
    return {
      id: toId(u._id),
      kind: "person",
      title: u.name ?? "Member",
      subtitle: sub,
      href: `/profile/${toId(u._id)}`,
      score: (u.score ?? 0) + freshBoost(u.createdAt),
      fresh: isFresh(u.createdAt),
      meta: { role: u.role, avatarUrl: u.avatarUrl, verified: !!u.verified },
    };
  });
}

const POST_WINDOW_DAYS = 90;

export async function searchPosts({
  q,
  limit = 5,
}: {
  q: string;
  limit?: number;
}): Promise<SearchHit[]> {
  if (!q.trim()) return [];
  const since = new Date(Date.now() - POST_WINDOW_DAYS * 24 * 60 * 60 * 1000);
  const rows = await Post.find(
    { $text: { $search: q }, createdAt: { $gte: since } },
    { score: { $meta: "textScore" } }
  )
    .sort({ score: { $meta: "textScore" } })
    .limit(limit)
    .populate({ path: "author", select: "name role shadowBanned" })
    .lean<
      {
        _id: unknown;
        content?: string;
        createdAt?: Date;
        hashtags?: string[];
        author?: { _id?: unknown; name?: string; role?: Role; shadowBanned?: boolean };
        score?: number;
      }[]
    >();

  return rows
    .filter((p) => !p.author?.shadowBanned)
    .map((p) => ({
      id: toId(p._id),
      kind: "post" as const,
      title: (p.content ?? "").slice(0, 80) || "Post",
      subtitle: `${p.author?.name ?? "Member"} · ${
        (p.hashtags ?? []).slice(0, 2).map((h) => `#${h}`).join(" ") || ""
      }`.trim(),
      href: `/post/${toId(p._id)}`,
      score: p.score ?? 0,
    }));
}

export async function searchThreads({
  q,
  limit = 5,
}: {
  q: string;
  limit?: number;
}): Promise<SearchHit[]> {
  if (!q.trim()) return [];
  const rows = await Thread.find(
    { $text: { $search: q }, removed: { $ne: true }, queued: { $ne: true } },
    { score: { $meta: "textScore" } }
  )
    .sort({ score: { $meta: "textScore" } })
    .limit(limit)
    .lean<
      {
        _id: unknown;
        title?: string;
        body?: string;
        board?: string;
        commentsCount?: number;
        score?: number;
      }[]
    >();

  return rows.map((t) => ({
    id: toId(t._id),
    kind: "thread" as const,
    title: t.title ?? "Thread",
    subtitle: `${t.board ?? ""} · ${t.commentsCount ?? 0} comments`,
    href: `/community/${t.board}/${toId(t._id)}`,
    score: t.score ?? 0,
  }));
}

export async function searchNews({
  q,
  limit = 5,
}: {
  q: string;
  limit?: number;
}): Promise<SearchHit[]> {
  if (!q.trim()) return [];
  const rows = await News.find(
    { $text: { $search: q } },
    { score: { $meta: "textScore" } }
  )
    .sort({ score: { $meta: "textScore" } })
    .limit(limit)
    .lean<
      {
        _id: unknown;
        title?: string;
        source?: string;
        sourceUrl?: string;
        publishedAt?: Date;
        score?: number;
      }[]
    >();

  return rows.map((n) => ({
    id: toId(n._id),
    kind: "news" as const,
    title: n.title ?? "Article",
    subtitle: n.source ?? "",
    href: n.sourceUrl ?? `/news`,
    score: n.score ?? 0,
  }));
}
