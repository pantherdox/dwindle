"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import {
  News,
  NewsSource,
  FundingTicker,
  WeeklyLeaderboard,
  EditorialPiece,
  NewsletterSubscription,
  Spotlight,
} from "@/models/News";
import { User } from "@/models/User";
import { requireAuth, requireAdmin, timeAgo, toId } from "./_util";
import { isoWeekKey } from "@/lib/news/hash";
import { ensureNewsletterSubscription, removeNewsletterSubscription } from "@/server/newsletter/subscribe";

const Category = z.enum([
  "funding",
  "policy",
  "deep-tech",
  "india",
  "global",
  "opinion",
  "editorial",
]);

const ListNews = z.object({
  category: Category.optional(),
  limit: z.number().int().min(1).max(40).optional(),
  geo: z.enum(["india", "global", "both"]).optional(),
  tags: z.array(z.string()).optional(),
});

type NewsLean = {
  _id: unknown;
  title?: string;
  summary?: string;
  source?: string;
  sourceUrl?: string;
  imageUrl?: string;
  category?: string;
  sector?: string;
  tags?: string[];
  geo?: string;
  isFeatured?: boolean;
  isEditorial?: boolean;
  author?: string;
  readMinutes?: number;
  publishedAt?: Date;
};

const TONES = [
  "from-violet-700/40 to-fuchsia-700/30",
  "from-cyan-700/40 to-emerald-700/30",
  "from-amber-700/40 to-rose-700/30",
  "from-sky-700/40 to-indigo-700/30",
];

// Phase 8.6 — feed personalisation. We pull the user's pinned sectors / geo
// and bias the news ordering by overlap. Falls back to plain recency when the
// user hasn't pinned anything.
export async function listNews(input: z.infer<typeof ListNews>) {
  const ctx = await requireAuth();
  const { category, limit = 12, geo: argGeo, tags: argTags } = ListNews.parse(input);

  const me = await User.findById(ctx.userId)
    .select("newsSectors newsGeo")
    .lean<{ newsSectors?: string[]; newsGeo?: "india" | "global" | "both" }>();
  const interestSectors = (argTags && argTags.length ? argTags : me?.newsSectors) ?? [];
  const effGeo = argGeo ?? me?.newsGeo ?? "both";

  const query: Record<string, unknown> = {};
  if (category) query.category = category;
  if (effGeo === "india" || effGeo === "global") query.geo = effGeo;

  if (interestSectors.length) {
    const rows = await News.aggregate<NewsLean & { _score: number }>([
      { $match: query },
      {
        $addFields: {
          _score: {
            $size: {
              $ifNull: [{ $setIntersection: ["$tags", interestSectors] }, []],
            },
          },
        },
      },
      { $sort: { _score: -1, publishedAt: -1 } },
      { $limit: limit },
    ]);
    return rows.map((n, i) => projectNews(n, i));
  }

  const rows = await News.find(query)
    .sort({ publishedAt: -1 })
    .limit(limit)
    .lean<NewsLean[]>();
  return rows.map((n, i) => projectNews(n, i));
}

function projectNews(n: NewsLean, i: number) {
  return {
    id: toId(n._id),
    title: n.title ?? "",
    summary: n.summary ?? "",
    source: n.source ?? "",
    sourceUrl: n.sourceUrl,
    imageUrl: n.imageUrl,
    category: n.category ?? "global",
    tag: n.category
      ? n.category.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
      : "News",
    ago: n.publishedAt ? timeAgo(n.publishedAt) : "",
    read: n.readMinutes ? `${n.readMinutes} min read` : "",
    isFeatured: !!n.isFeatured,
    isEditorial: !!n.isEditorial,
    author: n.author ?? "",
    tone: TONES[i % TONES.length],
  };
}

export async function getFeaturedNews() {
  await requireAuth();
  const n = await News.findOne({ isFeatured: true })
    .sort({ publishedAt: -1 })
    .lean<NewsLean>();
  if (!n) return null;
  return {
    title: n.title ?? "",
    summary: n.summary ?? "",
    category: (n.category ?? "global").replace(/-/g, " "),
    author: n.author ?? "",
    ago: n.publishedAt ? timeAgo(n.publishedAt) : "",
    read: n.readMinutes ? `${n.readMinutes} min read` : "",
    imageUrl: n.imageUrl,
  };
}

// Phase 8.4 — surface the latest *published* editorial. Drafts and scheduled
// pieces are filtered out at the source.
export async function getEditorial() {
  await requireAuth();
  const e = await EditorialPiece.findOne({ status: "published" })
    .sort({ publishedAt: -1 })
    .lean<{ title?: string; subtitle?: string; body?: string; slug?: string }>();
  if (e) {
    const body = (e.body ?? "").slice(0, 240);
    return { title: e.title ?? "", body, slug: e.slug ?? null };
  }
  // Legacy fallback: an editorial flagged on the News collection.
  const n = await News.findOne({ isEditorial: true })
    .sort({ publishedAt: -1 })
    .lean<NewsLean>();
  if (!n) return null;
  return { title: n.title ?? "", body: n.summary ?? "", slug: null };
}

export async function listFundingTicker(limit = 10) {
  await requireAuth();
  const rows = await FundingTicker.find()
    .sort({ publishedAt: -1 })
    .limit(limit)
    .lean<{ _id: unknown; company?: string; amount?: string; round?: string }[]>();
  return rows.map((r) => `${r.company} ${r.round ? `(${r.round})` : ""} ${r.amount ?? ""}`.trim());
}

// Phase 8.3 — pull the latest leaderboard doc. Falls back to a live
// aggregation if the Monday cron hasn't fired yet (fresh deploy).
export async function getWeeklyFunding(limit = 5) {
  await requireAuth();
  const lb = await WeeklyLeaderboard.findOne()
    .sort({ weekStart: -1 })
    .lean<{
      entries?: Array<{
        rank?: number;
        company?: string;
        amount?: string;
        round?: string;
      }>;
    }>();
  if (lb?.entries?.length) {
    return lb.entries.slice(0, limit).map((e) => ({
      rank: String(e.rank ?? 0).padStart(2, "0"),
      name: e.company ?? "Company",
      sub: e.round ?? "",
      amount: e.amount ?? "—",
    }));
  }
  // Fallback: top by amount over last 7d.
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const rows = await FundingTicker.find({ publishedAt: { $gte: since } })
    .sort({ amountUsd: -1, publishedAt: -1 })
    .limit(limit)
    .lean<{ company?: string; amount?: string; round?: string }[]>();
  return rows.map((r, i) => ({
    rank: String(i + 1).padStart(2, "0"),
    name: r.company ?? "Company",
    sub: r.round ?? "",
    amount: r.amount ?? "—",
  }));
}

// === 8.2 admin override ===

const ManualTicker = z.object({
  company: z.string().min(1).max(120),
  amount: z.string().max(40).optional(),
  amountUsd: z.number().nonnegative().optional(),
  round: z.string().max(60).optional(),
  sector: z.string().max(60).optional(),
  geo: z.enum(["india", "global"]).optional(),
  sourceUrl: z.string().url().optional(),
});

export async function adminCreateFundingEntry(input: z.infer<typeof ManualTicker>) {
  await requireAdmin();
  const data = ManualTicker.parse(input);
  await FundingTicker.create({ ...data, isManual: true });
  revalidatePath("/news");
  revalidatePath("/admin/news");
  return { ok: true };
}

export async function adminDeleteFundingEntry(id: string) {
  await requireAdmin();
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("INVALID_ID");
  await FundingTicker.deleteOne({ _id: id });
  revalidatePath("/news");
  revalidatePath("/admin/news");
  return { ok: true };
}

export async function adminListFundingEntries(limit = 50) {
  await requireAdmin();
  const rows = await FundingTicker.find()
    .sort({ publishedAt: -1 })
    .limit(limit)
    .lean<{
      _id: unknown;
      company?: string;
      amount?: string;
      round?: string;
      geo?: string;
      isManual?: boolean;
      publishedAt?: Date;
    }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    company: r.company ?? "",
    amount: r.amount ?? "",
    round: r.round ?? "",
    geo: r.geo ?? "global",
    isManual: !!r.isManual,
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : "",
  }));
}

// === 8.1 admin news-source CRUD ===

const SourceInput = z.object({
  name: z.string().min(1).max(80),
  url: z.string().url(),
  category: Category,
  geo: z.enum(["india", "global"]),
  isActive: z.boolean().optional(),
});

export async function adminListSources() {
  await requireAdmin();
  const rows = await NewsSource.find()
    .sort({ name: 1 })
    .lean<{
      _id: unknown;
      name?: string;
      url?: string;
      category?: string;
      geo?: string;
      isActive?: boolean;
      lastPolledAt?: Date;
      lastError?: string;
    }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    name: r.name ?? "",
    url: r.url ?? "",
    category: r.category ?? "global",
    geo: r.geo ?? "global",
    isActive: !!r.isActive,
    lastPolledAt: r.lastPolledAt ? r.lastPolledAt.toISOString() : null,
    lastError: r.lastError ?? null,
  }));
}

export async function adminUpsertSource(input: z.infer<typeof SourceInput>) {
  await requireAdmin();
  const data = SourceInput.parse(input);
  await NewsSource.updateOne(
    { name: data.name },
    {
      $set: {
        url: data.url,
        category: data.category,
        geo: data.geo,
        isActive: data.isActive ?? true,
      },
    },
    { upsert: true }
  );
  revalidatePath("/admin/news");
  return { ok: true };
}

export async function adminToggleSource(input: { id: string; isActive: boolean }) {
  await requireAdmin();
  if (!mongoose.Types.ObjectId.isValid(input.id)) throw new Error("INVALID_ID");
  await NewsSource.updateOne({ _id: input.id }, { $set: { isActive: input.isActive } });
  revalidatePath("/admin/news");
  return { ok: true };
}

// === 8.4 editorial CMS server actions ===

const EditorialInput = z.object({
  id: z.string().optional(),
  title: z.string().min(1).max(200),
  subtitle: z.string().max(280).optional(),
  heroImageUrl: z.string().url().optional().or(z.literal("").transform(() => undefined)),
  body: z.string().min(1).max(50_000),
  tags: z.array(z.string()).max(20).optional(),
  geo: z.enum(["india", "global"]).optional(),
  status: z.enum(["draft", "scheduled", "published"]),
  publishAt: z.string().datetime().optional(),
});

function slugify(s: string) {
  return s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 80);
}

export async function adminSaveEditorial(input: z.infer<typeof EditorialInput>) {
  const ctx = await requireAdmin();
  const data = EditorialInput.parse(input);
  if (data.status === "scheduled" && !data.publishAt) {
    throw new Error("PUBLISH_AT_REQUIRED");
  }
  const me = await User.findById(ctx.userId).select("name").lean<{ name?: string }>();
  const update = {
    title: data.title,
    subtitle: data.subtitle,
    heroImageUrl: data.heroImageUrl,
    body: data.body,
    tags: data.tags ?? [],
    geo: data.geo ?? "global",
    author: ctx.userId,
    authorName: me?.name,
    status: data.status,
    publishAt: data.publishAt ? new Date(data.publishAt) : undefined,
    publishedAt: data.status === "published" ? new Date() : undefined,
  };
  let docId: string;
  if (data.id && mongoose.Types.ObjectId.isValid(data.id)) {
    await EditorialPiece.updateOne({ _id: data.id }, { $set: update });
    docId = data.id;
  } else {
    const slug = `${slugify(data.title)}-${Math.random().toString(36).slice(2, 7)}`;
    const created = await EditorialPiece.create({ ...update, slug });
    docId = toId(created._id);
  }
  revalidatePath("/admin/editorial");
  revalidatePath("/news");
  return { ok: true, id: docId };
}

export async function adminDeleteEditorial(id: string) {
  await requireAdmin();
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("INVALID_ID");
  await EditorialPiece.deleteOne({ _id: id });
  revalidatePath("/admin/editorial");
  revalidatePath("/news");
  return { ok: true };
}

export async function adminListEditorials() {
  await requireAdmin();
  const rows = await EditorialPiece.find()
    .sort({ updatedAt: -1 })
    .limit(200)
    .lean<{
      _id: unknown;
      title?: string;
      subtitle?: string;
      status?: string;
      publishAt?: Date;
      publishedAt?: Date;
      authorName?: string;
      tags?: string[];
      slug?: string;
      updatedAt?: Date;
    }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    title: r.title ?? "",
    subtitle: r.subtitle ?? "",
    status: (r.status as "draft" | "scheduled" | "published") ?? "draft",
    publishAt: r.publishAt ? r.publishAt.toISOString() : null,
    publishedAt: r.publishedAt ? r.publishedAt.toISOString() : null,
    authorName: r.authorName ?? "",
    tags: r.tags ?? [],
    slug: r.slug ?? "",
    updatedAt: r.updatedAt ? r.updatedAt.toISOString() : "",
  }));
}

// Returns a single piece by id. Admin-only, used by the edit screen and
// preview. Drafts are invisible to non-admins by virtue of this gate.
export async function adminGetEditorial(id: string) {
  await requireAdmin();
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const e = await EditorialPiece.findById(id).lean<{
    _id: unknown;
    title?: string;
    subtitle?: string;
    heroImageUrl?: string;
    body?: string;
    tags?: string[];
    geo?: "india" | "global";
    status?: "draft" | "scheduled" | "published";
    publishAt?: Date;
    publishedAt?: Date;
    slug?: string;
  }>();
  if (!e) return null;
  return {
    id: toId(e._id),
    title: e.title ?? "",
    subtitle: e.subtitle ?? "",
    heroImageUrl: e.heroImageUrl ?? "",
    body: e.body ?? "",
    tags: e.tags ?? [],
    geo: e.geo ?? "global",
    status: e.status ?? "draft",
    publishAt: e.publishAt ? e.publishAt.toISOString() : "",
    slug: e.slug ?? "",
  };
}

// Public read of a published editorial by slug. Returns null for non-published
// pieces (the draft-invisibility acceptance criterion).
export async function getPublishedEditorial(slug: string) {
  await requireAuth();
  const e = await EditorialPiece.findOne({ slug, status: "published" }).lean<{
    _id: unknown;
    title?: string;
    subtitle?: string;
    heroImageUrl?: string;
    body?: string;
    authorName?: string;
    tags?: string[];
    publishedAt?: Date;
  }>();
  if (!e) return null;
  return {
    id: toId(e._id),
    title: e.title ?? "",
    subtitle: e.subtitle ?? "",
    heroImageUrl: e.heroImageUrl ?? "",
    body: e.body ?? "",
    authorName: e.authorName ?? "",
    tags: e.tags ?? [],
    ago: e.publishedAt ? timeAgo(e.publishedAt) : "",
  };
}

// === 8.6 sector + geo interests ===

const InterestInput = z.object({
  sectors: z.array(z.string().min(1).max(40)).max(20),
  geo: z.enum(["india", "global", "both"]),
});

export async function getNewsInterests() {
  const ctx = await requireAuth();
  const u = await User.findById(ctx.userId)
    .select("newsSectors newsGeo")
    .lean<{ newsSectors?: string[]; newsGeo?: "india" | "global" | "both" }>();
  return {
    sectors: u?.newsSectors ?? [],
    geo: u?.newsGeo ?? "both",
  };
}

export async function updateNewsInterests(input: z.infer<typeof InterestInput>) {
  const ctx = await requireAuth();
  const data = InterestInput.parse(input);
  // Phase 10.5: the same sectors that bias News ordering are the strongest
  // explicit signal we have for feed personalisation. Sync `interestSectors`
  // alongside `newsSectors` so a user only has to set this once.
  await User.updateOne(
    { _id: ctx.userId },
    {
      $set: {
        newsSectors: data.sectors,
        newsGeo: data.geo,
        interestSectors: data.sectors,
      },
    }
  );
  revalidatePath("/news");
  revalidatePath("/settings/interests");
  revalidatePath("/home");
  return { ok: true };
}

// === 8.5 newsletter prefs ===

const NewsletterPref = z.object({
  enabled: z.boolean(),
  email: z.string().email().optional(),
});

export async function getNewsletterPref() {
  const ctx = await requireAuth();
  const me = await User.findById(ctx.userId)
    .select("email name")
    .lean<{ email?: string; name?: string }>();
  if (!me?.email) return { enabled: false, email: "" };
  const sub = await NewsletterSubscription.findOne({ email: me.email }).lean<{
    frequency?: "weekly" | "off";
    unsubscribedAt?: Date;
  }>();
  return {
    enabled: !!sub && sub.frequency !== "off" && !sub.unsubscribedAt,
    email: me.email,
  };
}

export async function updateNewsletterPref(input: z.infer<typeof NewsletterPref>) {
  const ctx = await requireAuth();
  const data = NewsletterPref.parse(input);
  const me = await User.findById(ctx.userId)
    .select("email name")
    .lean<{ email?: string; name?: string }>();
  const email = data.email ?? me?.email;
  if (!email) throw new Error("NO_EMAIL");
  if (data.enabled) {
    await ensureNewsletterSubscription({ userId: ctx.userId, email, name: me?.name });
  } else {
    await removeNewsletterSubscription({ email });
  }
  revalidatePath("/settings/notifications");
  return { ok: true };
}

// === 8.7 spotlight surfacing ===

export async function getActiveSpotlights() {
  await requireAuth();
  const now = new Date();
  const rows = await Spotlight.find({ startsAt: { $lte: now }, endsAt: { $gte: now } })
    .populate({ path: "user", select: "name avatarUrl role founder investor consultant" })
    .lean<{
      _id: unknown;
      blurb?: string;
      role?: string;
      user?: {
        _id?: unknown;
        name?: string;
        avatarUrl?: string;
        founder?: { headline?: string };
        investor?: { firm?: string; title?: string };
        consultant?: { specialization?: string[] };
      };
    }[]>();
  return rows
    .filter((r) => r.user)
    .map((r) => ({
      id: toId(r._id),
      userId: toId(r.user?._id),
      name: r.user?.name ?? "Member",
      avatarUrl: r.user?.avatarUrl,
      role: r.role ?? "founder",
      subtitle:
        r.user?.founder?.headline ||
        [r.user?.investor?.title, r.user?.investor?.firm].filter(Boolean).join(" @ ") ||
        r.user?.consultant?.specialization?.[0] ||
        "Spotlight",
      blurb: r.blurb ?? "",
    }));
}

const SpotlightInput = z.object({
  userId: z.string().min(1),
  role: z.enum(["founder", "investor", "lawyer", "ca"]),
  blurb: z.string().max(280).optional(),
  weekKey: z.string().optional(),
});

export async function adminPromoteSpotlight(input: z.infer<typeof SpotlightInput>) {
  const ctx = await requireAdmin();
  const data = SpotlightInput.parse(input);
  if (!mongoose.Types.ObjectId.isValid(data.userId)) throw new Error("INVALID_USER");
  const target = await User.findById(data.userId).select("role").lean<{ role?: string }>();
  if (!target) throw new Error("USER_NOT_FOUND");
  if (target.role !== data.role) throw new Error("ROLE_MISMATCH");
  const weekKey = data.weekKey ?? isoWeekKey(new Date());
  const startsAt = new Date();
  const endsAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
  try {
    await Spotlight.create({
      user: data.userId,
      role: data.role,
      weekKey,
      blurb: data.blurb,
      promotedBy: ctx.userId,
      startsAt,
      endsAt,
    });
  } catch (e) {
    if ((e as { code?: number }).code === 11000) {
      throw new Error("ROLE_ALREADY_SPOTLIGHTED");
    }
    throw e;
  }
  revalidatePath("/admin/news");
  revalidatePath("/home");
  return { ok: true };
}

export async function adminListSpotlights() {
  await requireAdmin();
  const rows = await Spotlight.find()
    .sort({ startsAt: -1 })
    .limit(50)
    .populate({ path: "user", select: "name role" })
    .lean<{
      _id: unknown;
      role?: string;
      weekKey?: string;
      blurb?: string;
      startsAt?: Date;
      endsAt?: Date;
      user?: { name?: string };
    }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    role: r.role ?? "",
    weekKey: r.weekKey ?? "",
    blurb: r.blurb ?? "",
    name: r.user?.name ?? "—",
    startsAt: r.startsAt ? r.startsAt.toISOString() : "",
    endsAt: r.endsAt ? r.endsAt.toISOString() : "",
  }));
}

export async function adminRevokeSpotlight(id: string) {
  await requireAdmin();
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("INVALID_ID");
  await Spotlight.deleteOne({ _id: id });
  revalidatePath("/admin/news");
  revalidatePath("/home");
  return { ok: true };
}

// Public-facing client refresh of the marquee ticker (Phase 8 acceptance:
// auto-refreshes every 60s). Server action so we don't need a separate API.
export async function refreshFundingTicker() {
  return listFundingTicker(10);
}
