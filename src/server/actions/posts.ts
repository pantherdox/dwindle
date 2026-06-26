"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import mongoose from "mongoose";
import { Post, Comment, Reaction } from "@/models/Post";
import { User } from "@/models/User";
import { Startup } from "@/models/Startup";
import { ModerationFlag } from "@/models/ModerationFlag";
import { requireAuth, timeAgo, toId } from "./_util";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { moderateText } from "@/lib/verification/moderation";
import { rankFeed, type RankablePost } from "@/server/feed/rank";
import { affinityByTarget, recordSignal } from "@/server/search/signals";

export type FeedPostDTO = {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: Role;
  authorRoleLabel: string;
  authorAvatarUrl?: string;
  authorSubtitle?: string;
  timeAgo: string;
  content: string;
  mediaUrl?: string;
  mediaCaption?: string;
  hashtags: string[];
  reactionsCount: number;
  interested: number;
  backed: number;
  comments: number;
};

type AuthorLean = {
  _id: unknown;
  name?: string;
  role?: Role;
  avatarUrl?: string;
  founder?: { headline?: string };
  investor?: { firm?: string; title?: string };
};

type PostLean = {
  _id: unknown;
  author?: AuthorLean | unknown;
  content?: string;
  mediaUrl?: string;
  mediaType?: string;
  hashtags?: string[];
  reactionsCount?: number;
  interestedCount?: number;
  backedCount?: number;
  commentsCount?: number;
  createdAt?: Date;
};

function authorSubtitle(a: AuthorLean | undefined) {
  if (!a) return undefined;
  return (
    a.founder?.headline ||
    [a.investor?.title, a.investor?.firm].filter(Boolean).join(" @ ") ||
    undefined
  );
}

function toFeedPost(p: PostLean): FeedPostDTO {
  const a = (p.author && typeof p.author === "object" && "_id" in p.author
    ? (p.author as AuthorLean)
    : undefined) as AuthorLean | undefined;
  const role = (a?.role ?? "founder") as Role;
  return {
    id: toId(p._id),
    authorId: toId(a?._id),
    authorName: a?.name ?? "Unknown",
    authorRole: role,
    authorRoleLabel: ROLE_LABEL[role] ?? "Member",
    authorAvatarUrl: a?.avatarUrl,
    authorSubtitle: authorSubtitle(a),
    timeAgo: p.createdAt ? timeAgo(p.createdAt) : "",
    content: p.content ?? "",
    mediaUrl: p.mediaUrl,
    mediaCaption: p.mediaUrl ? "VIEW DECK" : undefined,
    hashtags: p.hashtags ?? [],
    reactionsCount: p.reactionsCount ?? 0,
    interested: p.interestedCount ?? 0,
    backed: p.backedCount ?? 0,
    comments: p.commentsCount ?? 0,
  };
}

export async function getFeedPosts(opts?: {
  cursor?: string;
  limit?: number;
}): Promise<{ posts: FeedPostDTO[]; nextCursor: string | null }> {
  const ctx = await requireAuth();
  const limit = Math.min(20, Math.max(1, opts?.limit ?? 15));

  const query: Record<string, unknown> = {};
  if (opts?.cursor) {
    try {
      query._id = { $lt: new mongoose.Types.ObjectId(opts.cursor) };
    } catch {
      // ignore bad cursor
    }
  }

  // Phase 4.7 acceptance: shadow-banned authors are excluded from feed
  // surfacing. We fetch ~3x the page to absorb filtered rows (cheaper than
  // a $lookup join) and then trim.
  const bannedRows = await User.find({ shadowBanned: true }).select("_id").lean<{ _id: unknown }[]>();
  const bannedIds = new Set(bannedRows.map((u) => toId(u._id)));

  void ctx;
  const overFetch = bannedIds.size > 0 ? Math.min(60, limit * 3 + 1) : limit + 1;
  const raw = await Post.find(query)
    .sort({ _id: -1 })
    .limit(overFetch)
    .populate({ path: "author", select: "name role avatarUrl founder investor shadowBanned" })
    .lean<PostLean[]>();
  if (bannedIds.size > 0) {
    for (let i = raw.length - 1; i >= 0; i--) {
      const author = raw[i].author as AuthorLean | undefined;
      if (author?._id && bannedIds.has(toId(author._id))) raw.splice(i, 1);
    }
    raw.length = Math.min(raw.length, limit + 1);
  }

  const slice = raw.slice(0, limit);
  const nextCursor = raw.length > limit ? toId(slice[slice.length - 1]?._id) : null;

  // Phase 10.5 — personalised ranking. Cursor pagination still walks the
  // chronological index (cheap); we only re-sort within the page so later
  // pages don't accidentally re-rank already-shown items above newer ones.
  // First page only — pagination beyond that stays chronological so infinite
  // scroll behaves predictably.
  if (!opts?.cursor && slice.length > 0) {
    const me = await User.findById(ctx.userId)
      .select("interestSectors followedUsers")
      .lean<{ interestSectors?: string[]; followedUsers?: unknown[] }>();
    const followed = new Set((me?.followedUsers ?? []).map((u) => toId(u)));
    const interests = new Set(me?.interestSectors ?? []);
    const affinity = await affinityByTarget({ userId: ctx.userId, kind: "post.react" });

    // Pull the sector of each post's parent startup in one batch — used by the
    // sectorAffinity weight.
    const startupIds = Array.from(
      new Set(
        slice
          .map((p) => (p as { startup?: unknown }).startup)
          .filter(Boolean)
          .map((s) => toId(s))
      )
    );
    let sectorByStartup = new Map<string, string>();
    if (startupIds.length > 0) {
      const startups = await Startup.find({
        _id: { $in: startupIds.map((id) => new mongoose.Types.ObjectId(id)) },
      })
        .select("sector")
        .lean<{ _id: unknown; sector?: string }[]>();
      sectorByStartup = new Map(
        startups.map((s) => [toId(s._id), s.sector ?? ""] as const)
      );
    }

    const rankable: (RankablePost & { _raw: typeof slice[number] })[] = slice.map((p) => {
      const author = (p.author && typeof p.author === "object" && "_id" in p.author
        ? (p.author as AuthorLean)
        : undefined);
      const authorId = toId(author?._id);
      const startupId = toId((p as { startup?: unknown }).startup);
      return {
        id: toId(p._id),
        author: {
          id: authorId,
          role: author?.role,
          followed: followed.has(authorId),
        },
        hashtags: p.hashtags ?? [],
        createdAt: p.createdAt ?? new Date(),
        reactionsCount: p.reactionsCount ?? 0,
        startupSector: sectorByStartup.get(startupId) || undefined,
        _raw: p,
      };
    });

    const ranked = rankFeed(rankable, {
      role: ctx.role,
      followedUserIds: followed,
      authorAffinity: affinity,
      interestSectors: interests,
      hashtagAffinity: new Map(),
    });
    const reordered = ranked.map((r) => r._raw);
    return { posts: reordered.map(toFeedPost), nextCursor };
  }

  return { posts: slice.map(toFeedPost), nextCursor };
}

const CreatePost = z.object({
  content: z.string().min(1).max(4000),
  mediaUrl: z.string().url().optional(),
  hashtags: z.array(z.string().min(1).max(40)).max(8).optional(),
});

export async function createPost(input: z.infer<typeof CreatePost>) {
  const ctx = await requireAuth();
  const data = CreatePost.parse(input);
  const post = await Post.create({
    author: ctx.userId,
    content: data.content,
    mediaUrl: data.mediaUrl,
    hashtags: data.hashtags ?? [],
  });
  // Phase 4.8: flag, don't block. Run moderation asynchronously — if it
  // returns flagged content we record a ModerationFlag for the admin queue.
  // Failures are swallowed so a moderation outage never blocks user mutations.
  void (async () => {
    try {
      const res = await moderateText(data.content);
      if (res.available && res.flagged) {
        await ModerationFlag.findOneAndUpdate(
          { targetType: "post", targetId: post._id },
          {
            $set: {
              targetAuthor: ctx.userId,
              provider: "openai",
              categories: res.categories,
              score: res.score,
              rawResult: res.raw,
              snapshot: data.content.slice(0, 500),
              status: "open",
            },
          },
          { upsert: true, new: true }
        );
      }
    } catch {
      // Best-effort; no user-facing error.
    }
  })();
  revalidatePath("/home");
  return { id: toId(post._id) };
}

const ToggleReaction = z.object({
  postId: z.string().min(1),
  kind: z.enum(["like", "interested", "backed", "insightful"]),
});

export async function toggleReaction(input: z.infer<typeof ToggleReaction>) {
  const ctx = await requireAuth();
  const { postId, kind } = ToggleReaction.parse(input);
  const counterField =
    kind === "interested" ? "interestedCount" : kind === "backed" ? "backedCount" : "reactionsCount";

  // Single atomic delete tells us whether the reaction was active.
  const deleted = await Reaction.findOneAndDelete({ post: postId, user: ctx.userId, kind });
  if (deleted) {
    await Post.updateOne({ _id: postId }, { $inc: { [counterField]: -1 } });
    revalidatePath("/home");
    return { active: false };
  }

  // Race-safe insert: unique index on { post, user, kind } enforces single membership.
  // If a concurrent caller inserted first we'll catch duplicate-key and treat as active
  // without double-incrementing the counter.
  try {
    await Reaction.create({ post: postId, user: ctx.userId, kind });
    await Post.updateOne({ _id: postId }, { $inc: { [counterField]: 1 } });
  } catch (e) {
    const code = (e as { code?: number; codeName?: string }).code;
    if (code !== 11000) throw e;
  }
  // Phase 10.5 implicit signal — author of the post is the affinity target.
  // We resolve it asynchronously so the reaction round-trip stays fast.
  void (async () => {
    const p = await Post.findById(postId).select("author").lean<{ author?: unknown }>();
    const authorId = toId(p?.author);
    if (authorId) {
      await recordSignal({ userId: ctx.userId, kind: "post.react", target: authorId });
    }
  })();
  revalidatePath("/home");
  return { active: true };
}

const AddComment = z.object({
  postId: z.string().min(1),
  content: z.string().min(1).max(2000),
});

export async function addComment(input: z.infer<typeof AddComment>) {
  const ctx = await requireAuth();
  const { postId, content } = AddComment.parse(input);
  const c = await Comment.create({ post: postId, author: ctx.userId, content });
  await Post.updateOne({ _id: postId }, { $inc: { commentsCount: 1 } });
  void (async () => {
    try {
      const res = await moderateText(content);
      if (res.available && res.flagged) {
        await ModerationFlag.findOneAndUpdate(
          { targetType: "comment", targetId: c._id },
          {
            $set: {
              targetAuthor: ctx.userId,
              provider: "openai",
              categories: res.categories,
              score: res.score,
              rawResult: res.raw,
              snapshot: content.slice(0, 500),
              status: "open",
            },
          },
          { upsert: true, new: true }
        );
      }
    } catch {
      // ignore
    }
  })();
  revalidatePath("/home");
  return { id: toId(c._id) };
}

export async function getTrendingHashtags(limit = 5): Promise<
  { tag: string; count: number }[]
> {
  await requireAuth();
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const rows = await Post.aggregate([
    { $match: { createdAt: { $gte: since }, hashtags: { $exists: true, $ne: [] } } },
    { $unwind: "$hashtags" },
    { $group: { _id: "$hashtags", count: { $sum: 1 } } },
    { $sort: { count: -1 } },
    { $limit: limit },
  ]);
  return rows.map((r) => ({ tag: `#${r._id}`, count: r.count }));
}

export async function getInvestorsToWatch(limit = 4) {
  const ctx = await requireAuth();
  // Phase 10.6 — drive the right-rail off the recommendation engine instead
  // of a flat "recently verified investor" list.
  const { recommendInvestors } = await import("@/server/feed/recommendations");
  const recs = await recommendInvestors({ userId: ctx.userId, limit });
  return recs.map((r) => ({
    id: r.id,
    name: r.name,
    sub: r.reason ? `${r.sub} · ${r.reason}` : r.sub,
    avatarUrl: r.avatarUrl,
  }));
}

// Phase 10.6 — "Startups for you" recommendations powering the investor home
// rail. Thin server-action wrapper around the recommendation engine so the
// client component imports a single named action rather than the engine.
export async function getStartupRecommendations(limit = 5) {
  const ctx = await requireAuth();
  const { recommendStartups } = await import("@/server/feed/recommendations");
  return recommendStartups({ userId: ctx.userId, limit });
}

// Phase 10.6 — "Professionals you might need" — keyed off the founder's
// current startup stage.
export async function getProfessionalRecommendations(limit = 3) {
  const ctx = await requireAuth();
  const { recommendProfessionals } = await import("@/server/feed/recommendations");
  return recommendProfessionals({ userId: ctx.userId, limit });
}
