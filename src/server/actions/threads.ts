"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import {
  Thread,
  ThreadVote,
  ThreadComment,
  CommentVote,
  Poll,
  PollVote,
  ThreadFollow,
  BoardModerator,
  ModerationLog,
  BoardAutoRule,
  BoardBan,
  SpamWhitelist,
} from "@/models/Community";
import { ModerationFlag } from "@/models/ModerationFlag";
import { User } from "@/models/User";
import type { Role } from "@/lib/types";
import { requireAuth, timeAgo, toId } from "./_util";
import { publishToThread, publishPublic, publishToUser } from "@/server/realtime/publish";
import { RT_EVENTS } from "@/server/realtime/events";
import {
  classifySpam,
  matchAutoRule,
  SPAM_WHITELIST_DAYS,
} from "@/lib/community/spam";
import { extractMentions, renderMarkdown, stripMarkdown } from "@/lib/community/markdown";
import { dispatchNotification } from "./notifications";

// ---------------------------------------------------------------------------
// Shared types & constants
// ---------------------------------------------------------------------------

const BOARDS = ["fundraising", "legal", "finance", "growth", "product", "hiring"] as const;
type Board = (typeof BOARDS)[number];

const EDIT_WINDOW_MS = 15 * 60 * 1000;

type UserLean = {
  _id?: unknown;
  name?: string;
  avatarUrl?: string;
  role?: Role;
  verified?: boolean;
  shadowBanned?: boolean;
};

type ThreadLean = {
  _id: unknown;
  board?: Board;
  kind?: string;
  title?: string;
  body?: string;
  author?: UserLean | unknown;
  score?: number;
  upvotes?: number;
  downvotes?: number;
  commentsCount?: number;
  amaEndsAt?: Date;
  createdAt?: Date;
  edited?: boolean;
  locked?: boolean;
  pinned?: boolean;
  removed?: boolean;
  queued?: boolean;
  acceptedAnswer?: unknown;
};

type CommentLean = {
  _id: unknown;
  thread?: unknown;
  parent?: unknown;
  depth?: number;
  content?: string;
  score?: number;
  edited?: boolean;
  removed?: boolean;
  queued?: boolean;
  createdAt?: Date;
  author?: UserLean | unknown;
};

function isUserObj(v: unknown): v is UserLean {
  return !!v && typeof v === "object" && "_id" in (v as object);
}

function formatEndsIn(end: Date) {
  const ms = end.getTime() - Date.now();
  if (ms <= 0) return null;
  const h = Math.floor(ms / (1000 * 60 * 60));
  const m = Math.floor((ms % (1000 * 60 * 60)) / (1000 * 60));
  return `ENDS IN ${h}H ${m}M`;
}

function hotRank(score: number, createdAt: Date) {
  const ageHours = (Date.now() - createdAt.getTime()) / (1000 * 60 * 60);
  return score / Math.pow(ageHours + 2, 1.5);
}

// ---------------------------------------------------------------------------
// Permission helpers
// ---------------------------------------------------------------------------

async function isWhitelisted(userId: string) {
  const row = await SpamWhitelist.findOne({
    user: userId,
    expiresAt: { $gt: new Date() },
  }).lean();
  return !!row;
}

async function isBoardModerator(userId: string, board: string) {
  const u = await User.findById(userId).select("role").lean<{ role?: Role }>();
  if (u?.role === "admin") return true;
  const row = await BoardModerator.findOne({ board, user: userId }).lean();
  return !!row;
}

async function isBannedFromBoard(userId: string, board: string) {
  const row = await BoardBan.findOne({
    board,
    user: userId,
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: { $gt: new Date() } }],
  }).lean();
  return !!row;
}

// Loads board auto-rules from the database, with a per-call cache via Map so
// matchAutoRule sees the same array per board. (The action layer is short-lived
// so we don't bother with module-level caching.)
async function loadAutoRules(board: string) {
  const rules = await BoardAutoRule.find({ board, enabled: true })
    .select("pattern flags action note")
    .lean<{ pattern: string; flags?: string; action?: "queue" | "remove"; note?: string }[]>();
  return rules;
}

// ---------------------------------------------------------------------------
// Listing
// ---------------------------------------------------------------------------

const ListThreads = z.object({
  board: z.enum(BOARDS).optional(),
  sort: z.enum(["hot", "new", "top"]).optional(),
  limit: z.number().int().min(1).max(50).optional(),
  verifiedOnly: z.boolean().optional(),
  hasAcceptedAnswer: z.boolean().optional(),
  authorRole: z.enum(["founder", "investor", "lawyer", "ca"]).optional(),
  q: z.string().trim().max(200).optional(),
});

export async function listThreads(input: z.infer<typeof ListThreads>) {
  await requireAuth();
  const opts = ListThreads.parse(input);
  const { board, sort = "hot", limit = 25, verifiedOnly, hasAcceptedAnswer, authorRole, q } = opts;

  const query: Record<string, unknown> = { removed: { $ne: true }, queued: { $ne: true } };
  if (board) query.board = board;
  if (verifiedOnly) query.authorVerified = true;
  if (authorRole) query.authorRole = authorRole;
  if (hasAcceptedAnswer) query.acceptedAnswer = { $exists: true, $ne: null };

  if (q) {
    // Atlas text index when available; falls back to regex on title.
    const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.$or = [
      { title: { $regex: safe, $options: "i" } },
      { body: { $regex: safe, $options: "i" } },
    ];
  }

  let rows: ThreadLean[];
  if (sort === "new") {
    rows = await Thread.find(query)
      .sort({ pinned: -1, createdAt: -1 })
      .limit(limit)
      .populate({ path: "author", select: "name avatarUrl role verified" })
      .lean<ThreadLean[]>();
  } else if (sort === "top") {
    rows = await Thread.find(query)
      .sort({ pinned: -1, score: -1 })
      .limit(limit)
      .populate({ path: "author", select: "name avatarUrl role verified" })
      .lean<ThreadLean[]>();
  } else {
    // hot — use precomputed hotRank set by cron + sort tiebreaker by score.
    rows = await Thread.find(query)
      .sort({ pinned: -1, hotRank: -1, score: -1 })
      .limit(Math.max(limit * 2, 50))
      .populate({ path: "author", select: "name avatarUrl role verified" })
      .lean<ThreadLean[]>();
    // Fold in any rows whose cached hotRank is stale by recomputing on read.
    rows = rows
      .map((t) => ({ t, r: hotRank(t.score ?? 0, t.createdAt ?? new Date()) }))
      .sort((a, b) => {
        // Pinned always wins.
        if (!!a.t.pinned !== !!b.t.pinned) return a.t.pinned ? -1 : 1;
        return b.r - a.r;
      })
      .slice(0, limit)
      .map((x) => x.t);
  }

  return rows.map((t) => {
    const author = isUserObj(t.author) ? t.author : null;
    return {
      id: toId(t._id),
      board: (t.board ?? "fundraising") as Board,
      kind: t.kind ?? "discussion",
      title: t.title ?? "",
      body: t.body ?? "",
      bodyHtml: t.body ? renderMarkdown(t.body) : "",
      bodyPreview: t.body ? stripMarkdown(t.body, 240) : "",
      score: t.score ?? 0,
      commentsCount: t.commentsCount ?? 0,
      amaEndsIn: t.amaEndsAt ? formatEndsIn(t.amaEndsAt) : null,
      isAma: t.kind === "ama" && (!t.amaEndsAt || t.amaEndsAt > new Date()),
      timeAgo: t.createdAt ? timeAgo(t.createdAt) : "",
      edited: !!t.edited,
      locked: !!t.locked,
      pinned: !!t.pinned,
      hasAcceptedAnswer: !!t.acceptedAnswer,
      author: author
        ? {
            id: toId(author._id),
            name: author.name ?? "Member",
            avatarUrl: author.avatarUrl,
            role: author.role,
            verified: !!author.verified,
          }
        : null,
    };
  });
}

export async function getBoardCounts() {
  await requireAuth();
  const rows = await Thread.aggregate([
    { $match: { removed: { $ne: true }, queued: { $ne: true } } },
    { $group: { _id: "$board", count: { $sum: 1 } } },
  ]);
  const map = new Map<string, number>();
  for (const r of rows) map.set(r._id, r.count);
  return BOARDS.map((b) => ({ id: b, count: map.get(b) ?? 0 }));
}

// ---------------------------------------------------------------------------
// Create / edit / delete thread
// ---------------------------------------------------------------------------

const PollOption = z.object({ label: z.string().min(1).max(80) });

const CreateThread = z.object({
  board: z.enum(BOARDS),
  kind: z.enum(["question", "discussion", "ama", "poll"]).optional(),
  title: z.string().min(3).max(200),
  body: z.string().max(8000).optional(),
  amaEndsAt: z.string().datetime().optional(),
  poll: z
    .object({
      options: z.array(PollOption).min(2).max(8),
      closesAt: z.string().datetime(),
      allowMulti: z.boolean().optional(),
    })
    .optional(),
});

async function snapshotAuthor(userId: string) {
  const u = await User.findById(userId)
    .select("role verified shadowBanned")
    .lean<{ role?: Role; verified?: boolean; shadowBanned?: boolean }>();
  return {
    role: u?.role,
    verified: !!u?.verified,
    shadowBanned: !!u?.shadowBanned,
  };
}

async function runSpamGate(opts: {
  board: Board;
  userId: string;
  text: string;
  shadowBanned: boolean;
}): Promise<{ queued: boolean; reason?: string; score: number; categories: string[]; raw?: unknown }> {
  // Shadow-banned users always go to the queue silently.
  if (opts.shadowBanned) {
    return { queued: true, reason: "shadow-ban", score: 1, categories: ["shadow-ban"] };
  }
  if (await isWhitelisted(opts.userId)) {
    return { queued: false, score: 0, categories: [] };
  }

  const rules = await loadAutoRules(opts.board);
  const matched = matchAutoRule(opts.text, rules);
  if (matched) {
    return {
      queued: true,
      reason: `rule:${matched.note ?? matched.pattern}`,
      score: 1,
      categories: ["auto-rule"],
    };
  }

  const spam = await classifySpam(opts.text);
  if (spam.shouldQueue) {
    return {
      queued: true,
      reason: spam.reasons.join(",") || "spam-classifier",
      score: spam.score,
      categories: spam.categories,
      raw: spam.raw,
    };
  }
  return { queued: false, score: spam.score, categories: [] };
}

// Acceptance criterion: a spammer posting 20 threads in 5 minutes gets
// shadow-banned automatically. We count queued+removed items by this author
// in the last 5 minutes; if it crosses SPAM_BURST_THRESHOLD, we silently
// flip `shadowBanned`. The shadow-ban hides their content from public
// surfaces until an admin reviews — much cheaper than a hard ban.
const SPAM_BURST_THRESHOLD = 5;
const SPAM_BURST_WINDOW_MS = 5 * 60 * 1000;

async function maybeAutoShadowBan(userId: string) {
  const u = await User.findById(userId)
    .select("shadowBanned")
    .lean<{ shadowBanned?: boolean }>();
  if (u?.shadowBanned) return;

  const since = new Date(Date.now() - SPAM_BURST_WINDOW_MS);
  const [tCount, cCount] = await Promise.all([
    Thread.countDocuments({ author: userId, queued: true, createdAt: { $gte: since } }),
    ThreadComment.countDocuments({ author: userId, queued: true, createdAt: { $gte: since } }),
  ]);
  if (tCount + cCount < SPAM_BURST_THRESHOLD) return;

  await User.updateOne(
    { _id: userId, shadowBanned: { $ne: true } },
    { $set: { shadowBanned: true, shadowBannedAt: new Date() } }
  );
  await ModerationLog.create({
    actor: userId, // self — auto-action; we don't have a system user
    action: "shadow-ban",
    target: { type: "user", id: userId },
    reason: `auto: ${tCount + cCount} queued in ${SPAM_BURST_WINDOW_MS / 60_000}m`,
    meta: { auto: true, threads: tCount, comments: cCount },
  });
}

async function flagModeration(opts: {
  targetType: "thread" | "comment";
  targetId: mongoose.Types.ObjectId;
  author: string;
  categories: string[];
  score: number;
  raw?: unknown;
  snapshot: string;
}) {
  await ModerationFlag.findOneAndUpdate(
    { targetType: opts.targetType, targetId: opts.targetId },
    {
      $set: {
        targetAuthor: opts.author,
        provider: opts.categories.includes("heuristic") ? "heuristic" : "openai",
        categories: opts.categories,
        score: opts.score,
        rawResult: opts.raw ?? {},
        snapshot: opts.snapshot.slice(0, 500),
        status: "open",
      },
    },
    { upsert: true, new: true }
  );
}

export async function createThread(input: z.infer<typeof CreateThread>) {
  const ctx = await requireAuth();
  const data = CreateThread.parse(input);

  if (await isBannedFromBoard(ctx.userId, data.board)) {
    throw new Error("BANNED_FROM_BOARD");
  }
  if (data.kind === "poll" && !data.poll) throw new Error("POLL_OPTIONS_REQUIRED");
  if (data.kind === "ama" && !data.amaEndsAt) throw new Error("AMA_END_REQUIRED");

  const snap = await snapshotAuthor(ctx.userId);
  const fullText = `${data.title}\n\n${data.body ?? ""}`;
  const spam = await runSpamGate({
    board: data.board,
    userId: ctx.userId,
    text: fullText,
    shadowBanned: snap.shadowBanned,
  });

  const t = await Thread.create({
    board: data.board,
    kind: data.kind ?? "discussion",
    title: data.title,
    body: data.body,
    author: ctx.userId,
    amaEndsAt: data.amaEndsAt ? new Date(data.amaEndsAt) : undefined,
    authorRole: snap.role,
    authorVerified: snap.verified,
    queued: spam.queued,
    queuedReason: spam.reason,
    queuedScore: spam.score,
  });

  if (spam.queued) {
    await flagModeration({
      targetType: "thread",
      targetId: t._id,
      author: ctx.userId,
      categories: spam.categories,
      score: spam.score,
      raw: spam.raw,
      snapshot: fullText,
    });
    await maybeAutoShadowBan(ctx.userId);
  }

  // Polls: persist option list and link 1:1.
  if (data.kind === "poll" && data.poll) {
    await Poll.create({
      thread: t._id,
      options: data.poll.options.map((o) => ({ label: o.label, votes: 0 })),
      closesAt: new Date(data.poll.closesAt),
      allowMulti: !!data.poll.allowMulti,
      totalVotes: 0,
    });
  }

  // Author auto-follows their own thread.
  await ThreadFollow.create({ thread: t._id, user: ctx.userId }).catch(() => null);

  // AMA host digest: a notification fires from a cron one hour before the AMA.
  // The cron looks up `kind === "ama"` and `amaEndsAt` to compute start time.

  // Mention pings for the body content (synchronous; non-blocking failure mode).
  if (!spam.queued && data.body) {
    await notifyMentions(data.body, {
      title: `Mentioned by ${ctx.userId}`,
      url: `/community?thread=${toId(t._id)}`,
      actorId: ctx.userId,
    });
  }

  revalidatePath("/community");
  return { id: toId(t._id), queued: spam.queued };
}

const EditThread = z.object({
  threadId: z.string().min(1),
  title: z.string().min(3).max(200).optional(),
  body: z.string().max(8000).optional(),
});

export async function editThread(input: z.infer<typeof EditThread>) {
  const ctx = await requireAuth();
  const { threadId, title, body } = EditThread.parse(input);
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");
  const t = await Thread.findById(threadId);
  if (!t) throw new Error("NOT_FOUND");
  if (t.locked) throw new Error("LOCKED");
  if (toId(t.author) !== ctx.userId) throw new Error("FORBIDDEN");

  const ageMs = Date.now() - new Date(t.createdAt).getTime();
  const lateEdit = ageMs > EDIT_WINDOW_MS;

  if (title !== undefined) t.title = title;
  if (body !== undefined) t.body = body;
  if (lateEdit) {
    t.edited = true;
    t.editedAt = new Date();
  }
  await t.save();
  revalidatePath("/community");
  return { id: threadId, edited: !!t.edited };
}

const DeleteThread = z.object({ threadId: z.string().min(1) });

export async function deleteThread(input: z.infer<typeof DeleteThread>) {
  const ctx = await requireAuth();
  const { threadId } = DeleteThread.parse(input);
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");
  const t = await Thread.findById(threadId);
  if (!t) throw new Error("NOT_FOUND");
  const u = await User.findById(ctx.userId).select("role").lean<{ role?: Role }>();
  const isAuthor = toId(t.author) === ctx.userId;
  const isMod = u?.role === "admin" || (await isBoardModerator(ctx.userId, t.board));
  if (!isAuthor && !isMod) throw new Error("FORBIDDEN");
  t.removed = true;
  t.removedAt = new Date();
  t.removedBy = new mongoose.Types.ObjectId(ctx.userId);
  await t.save();
  revalidatePath("/community");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Voting (threads & comments)
// ---------------------------------------------------------------------------

const Vote = z.object({
  threadId: z.string().min(1),
  dir: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
});

export async function vote(input: z.infer<typeof Vote>) {
  const ctx = await requireAuth();
  const { threadId, dir } = Vote.parse(input);
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");

  const existing = await ThreadVote.findOne({ thread: threadId, user: ctx.userId });
  let delta = 0;
  let upDelta = 0;
  let downDelta = 0;
  if (!existing) {
    if (dir === 0) return { delta: 0 };
    await ThreadVote.create({ thread: threadId, user: ctx.userId, dir });
    delta = dir;
    if (dir === 1) upDelta = 1;
    else downDelta = 1;
  } else if (dir === 0) {
    delta = -existing.dir;
    if (existing.dir === 1) upDelta = -1;
    else downDelta = -1;
    await existing.deleteOne();
  } else if (existing.dir !== dir) {
    delta = dir - existing.dir;
    upDelta = dir === 1 ? 1 : -1;
    downDelta = dir === -1 ? 1 : -1;
    existing.dir = dir;
    await existing.save();
  }

  if (delta !== 0) {
    await Thread.updateOne(
      { _id: threadId },
      { $inc: { score: delta, upvotes: upDelta, downvotes: downDelta } }
    );
    await publishPublic(`thread-${threadId}`, RT_EVENTS.scoreChanged, { threadId, delta });
  }
  revalidatePath("/community");
  return { delta };
}

const VoteComment = z.object({
  commentId: z.string().min(1),
  dir: z.union([z.literal(1), z.literal(-1), z.literal(0)]),
});

export async function voteComment(input: z.infer<typeof VoteComment>) {
  const ctx = await requireAuth();
  const { commentId, dir } = VoteComment.parse(input);
  if (!mongoose.Types.ObjectId.isValid(commentId)) throw new Error("INVALID_ID");

  const existing = await CommentVote.findOne({ comment: commentId, user: ctx.userId });
  let delta = 0;
  if (!existing) {
    if (dir === 0) return { delta: 0 };
    await CommentVote.create({ comment: commentId, user: ctx.userId, dir });
    delta = dir;
  } else if (dir === 0) {
    delta = -existing.dir;
    await existing.deleteOne();
  } else if (existing.dir !== dir) {
    delta = dir - existing.dir;
    existing.dir = dir;
    await existing.save();
  }
  if (delta !== 0) {
    await ThreadComment.updateOne({ _id: commentId }, { $inc: { score: delta } });
  }
  return { delta };
}

// ---------------------------------------------------------------------------
// Comments — threaded, with AMA host-only window
// ---------------------------------------------------------------------------

const AddThreadComment = z.object({
  threadId: z.string().min(1),
  parentId: z.string().min(1).optional(),
  content: z.string().min(1).max(4000),
});

export async function addThreadComment(input: z.infer<typeof AddThreadComment>) {
  const ctx = await requireAuth();
  const { threadId, parentId, content } = AddThreadComment.parse(input);
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");

  const thread = await Thread.findById(threadId).select(
    "board author kind amaEndsAt locked removed"
  );
  if (!thread || thread.removed) throw new Error("NOT_FOUND");
  if (thread.locked) throw new Error("LOCKED");
  if (await isBannedFromBoard(ctx.userId, thread.board)) throw new Error("BANNED_FROM_BOARD");

  let parent: { _id: unknown; depth?: number; thread?: unknown } | null = null;
  let depth = 0;
  if (parentId) {
    if (!mongoose.Types.ObjectId.isValid(parentId)) throw new Error("INVALID_PARENT");
    parent = await ThreadComment.findById(parentId)
      .select("thread depth")
      .lean<{ _id: unknown; depth?: number; thread?: unknown }>();
    if (!parent || toId(parent.thread) !== threadId) throw new Error("INVALID_PARENT");
    depth = Math.min(2, (parent.depth ?? 0) + 1);
    if ((parent.depth ?? 0) >= 2) throw new Error("MAX_DEPTH");
  }

  // 9.4 — AMA host restriction. During the window, only the host can reply
  // (post answers); top-level comments are reserved for member questions.
  // After the window ends, everyone can reply freely.
  const inAmaWindow =
    thread.kind === "ama" && thread.amaEndsAt && new Date(thread.amaEndsAt) > new Date();
  if (inAmaWindow && depth > 0 && toId(thread.author) !== ctx.userId) {
    throw new Error("AMA_HOST_ONLY");
  }

  const snap = await snapshotAuthor(ctx.userId);
  const spam = await runSpamGate({
    board: thread.board,
    userId: ctx.userId,
    text: content,
    shadowBanned: snap.shadowBanned,
  });

  const c = await ThreadComment.create({
    thread: threadId,
    parent: parent ? parent._id : null,
    depth,
    author: ctx.userId,
    content,
    queued: spam.queued,
    queuedReason: spam.reason,
  });

  if (spam.queued) {
    await flagModeration({
      targetType: "comment",
      targetId: c._id,
      author: ctx.userId,
      categories: spam.categories,
      score: spam.score,
      raw: spam.raw,
      snapshot: content,
    });
    await maybeAutoShadowBan(ctx.userId);
  } else {
    await Thread.updateOne({ _id: threadId }, { $inc: { commentsCount: 1 } });

    const author = await User.findById(ctx.userId)
      .select("name avatarUrl role verified")
      .lean<UserLean>();
    await publishToThread(threadId, RT_EVENTS.threadComment, {
      id: toId(c._id),
      threadId,
      parentId: parent ? toId(parent._id) : null,
      depth,
      content,
      contentHtml: renderMarkdown(content),
      createdAt: c.createdAt,
      isHost: toId(thread.author) === ctx.userId,
      author: {
        id: ctx.userId,
        name: author?.name ?? "Member",
        avatarUrl: author?.avatarUrl,
        role: author?.role,
        verified: !!author?.verified,
      },
    });

    // 9.9 notifications:
    //  - thread author (unless self-replying)
    //  - parent comment author (reply notification)
    //  - everyone following the thread (excluding self & already-notified)
    //  - @mentions in body
    const notifiedSet = new Set<string>([ctx.userId]);
    const notifyOne = async (userId: string, title: string, body: string) => {
      if (notifiedSet.has(userId)) return;
      notifiedSet.add(userId);
      try {
        await dispatchNotification({
          userId,
          type: "message",
          payload: {
            title,
            body,
            url: `/community?thread=${threadId}`,
            actorId: ctx.userId,
          },
        });
      } catch {
        /* notification failures are non-fatal */
      }
    };

    const threadAuthorId = toId(thread.author);
    const preview = stripMarkdown(content, 140);
    if (threadAuthorId && threadAuthorId !== ctx.userId) {
      await notifyOne(
        threadAuthorId,
        `${author?.name ?? "Someone"} replied to your thread`,
        preview
      );
    }
    if (parent) {
      const parentFull = await ThreadComment.findById(parent._id).select("author").lean<{
        author?: unknown;
      }>();
      const parentAuthor = parentFull?.author ? toId(parentFull.author) : null;
      if (parentAuthor && parentAuthor !== ctx.userId) {
        await notifyOne(parentAuthor, `${author?.name ?? "Someone"} replied to your comment`, preview);
      }
    }
    const followers = await ThreadFollow.find({ thread: threadId })
      .select("user")
      .lean<{ user: unknown }[]>();
    for (const f of followers) {
      const uid = toId(f.user);
      if (uid && uid !== ctx.userId) {
        await notifyOne(uid, `New activity on a thread you follow`, preview);
      }
    }
    await notifyMentions(content, {
      title: `${author?.name ?? "Someone"} mentioned you`,
      body: preview,
      url: `/community?thread=${threadId}`,
      actorId: ctx.userId,
    });
  }

  revalidatePath("/community");
  return { id: toId(c._id), queued: spam.queued, depth };
}

const ListComments = z.object({
  threadId: z.string().min(1),
  limit: z.number().int().min(1).max(200).optional(),
});

export async function listThreadComments(input: z.infer<typeof ListComments>) {
  await requireAuth();
  const { threadId, limit = 100 } = ListComments.parse(input);
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");

  const thread = await Thread.findById(threadId).select("author acceptedAnswer").lean<{
    author?: unknown;
    acceptedAnswer?: unknown;
  }>();
  const hostId = thread?.author ? toId(thread.author) : null;
  const acceptedId = thread?.acceptedAnswer ? toId(thread.acceptedAnswer) : null;

  const rows = await ThreadComment.find({
    thread: threadId,
    removed: { $ne: true },
    queued: { $ne: true },
  })
    .sort({ createdAt: 1 })
    .limit(limit)
    .populate({ path: "author", select: "name avatarUrl role verified" })
    .lean<CommentLean[]>();

  return rows.map((c) => {
    const author = isUserObj(c.author) ? c.author : null;
    return {
      id: toId(c._id),
      parentId: c.parent ? toId(c.parent) : null,
      depth: c.depth ?? 0,
      content: c.content ?? "",
      contentHtml: renderMarkdown(c.content ?? ""),
      score: c.score ?? 0,
      time: c.createdAt ? timeAgo(c.createdAt) : "",
      createdAt: c.createdAt,
      edited: !!c.edited,
      isHost: !!(hostId && author && toId(author._id) === hostId),
      isAccepted: acceptedId === toId(c._id),
      author: author
        ? {
            id: toId(author._id),
            name: author.name ?? "Member",
            avatarUrl: author.avatarUrl,
            role: author.role,
            verified: !!author.verified,
          }
        : null,
    };
  });
}

const EditComment = z.object({
  commentId: z.string().min(1),
  content: z.string().min(1).max(4000),
});

export async function editComment(input: z.infer<typeof EditComment>) {
  const ctx = await requireAuth();
  const { commentId, content } = EditComment.parse(input);
  if (!mongoose.Types.ObjectId.isValid(commentId)) throw new Error("INVALID_ID");
  const c = await ThreadComment.findById(commentId);
  if (!c) throw new Error("NOT_FOUND");
  if (toId(c.author) !== ctx.userId) throw new Error("FORBIDDEN");
  const lateEdit = Date.now() - new Date(c.createdAt).getTime() > EDIT_WINDOW_MS;
  c.content = content;
  if (lateEdit) {
    c.edited = true;
    c.editedAt = new Date();
  }
  await c.save();
  return { id: commentId, edited: !!c.edited };
}

const AcceptAnswer = z.object({
  threadId: z.string().min(1),
  commentId: z.string().min(1),
});

export async function acceptAnswer(input: z.infer<typeof AcceptAnswer>) {
  const ctx = await requireAuth();
  const { threadId, commentId } = AcceptAnswer.parse(input);
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");
  const t = await Thread.findById(threadId);
  if (!t) throw new Error("NOT_FOUND");
  if (toId(t.author) !== ctx.userId) throw new Error("FORBIDDEN");
  t.acceptedAnswer = new mongoose.Types.ObjectId(commentId);
  await t.save();
  revalidatePath("/community");
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Polls
// ---------------------------------------------------------------------------

const PollVoteInput = z.object({
  threadId: z.string().min(1),
  optionIds: z.array(z.string().min(1)).min(1).max(8),
});

export async function getPoll(threadId: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");
  const poll = await Poll.findOne({ thread: threadId }).lean<{
    _id: unknown;
    options?: { _id: unknown; label?: string; votes?: number }[];
    closesAt?: Date;
    allowMulti?: boolean;
    totalVotes?: number;
  }>();
  if (!poll) return null;
  const myVotes = await PollVote.find({ poll: poll._id, user: ctx.userId })
    .select("option")
    .lean<{ option: unknown }[]>();
  const myOptionIds = new Set(myVotes.map((v) => toId(v.option)));
  return {
    id: toId(poll._id),
    closesAt: poll.closesAt,
    closed: !!(poll.closesAt && poll.closesAt < new Date()),
    allowMulti: !!poll.allowMulti,
    totalVotes: poll.totalVotes ?? 0,
    options: (poll.options ?? []).map((o) => ({
      id: toId(o._id),
      label: o.label ?? "",
      votes: o.votes ?? 0,
      mine: myOptionIds.has(toId(o._id)),
    })),
  };
}

export async function votePoll(input: z.infer<typeof PollVoteInput>) {
  const ctx = await requireAuth();
  const { threadId, optionIds } = PollVoteInput.parse(input);
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");

  const poll = await Poll.findOne({ thread: threadId });
  if (!poll) throw new Error("POLL_NOT_FOUND");
  if (poll.closesAt && poll.closesAt < new Date()) throw new Error("POLL_CLOSED");
  if (!poll.allowMulti && optionIds.length > 1) throw new Error("SINGLE_VOTE_ONLY");

  // Validate all option IDs against the poll.
  const valid = new Set(poll.options.map((o: { _id: { toString(): string } }) => toId(o._id)));
  for (const oid of optionIds) if (!valid.has(oid)) throw new Error("INVALID_OPTION");

  // Wipe old votes (single-vote replacement; multi-vote: full replace too).
  const oldVotes = await PollVote.find({ poll: poll._id, user: ctx.userId }).lean<{
    option: unknown;
  }[]>();
  if (oldVotes.length) {
    for (const v of oldVotes) {
      await Poll.updateOne(
        { _id: poll._id, "options._id": v.option },
        { $inc: { "options.$.votes": -1, totalVotes: -1 } }
      );
    }
    await PollVote.deleteMany({ poll: poll._id, user: ctx.userId });
  }

  for (const oid of optionIds) {
    await PollVote.create({ poll: poll._id, user: ctx.userId, option: oid });
    await Poll.updateOne(
      { _id: poll._id, "options._id": oid },
      { $inc: { "options.$.votes": 1, totalVotes: 1 } }
    );
  }

  // Realtime fanout: anyone watching the thread's poll channel gets live counts.
  const refreshed = await Poll.findById(poll._id).lean<{
    _id: unknown;
    options?: { _id: unknown; label?: string; votes?: number }[];
    totalVotes?: number;
  }>();
  await publishPublic(`thread-${threadId}`, "poll-changed", {
    threadId,
    totalVotes: refreshed?.totalVotes ?? 0,
    options: (refreshed?.options ?? []).map((o) => ({
      id: toId(o._id),
      votes: o.votes ?? 0,
    })),
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Follow / unfollow thread
// ---------------------------------------------------------------------------

const FollowInput = z.object({ threadId: z.string().min(1) });

export async function followThread(input: z.infer<typeof FollowInput>) {
  const ctx = await requireAuth();
  const { threadId } = FollowInput.parse(input);
  if (!mongoose.Types.ObjectId.isValid(threadId)) throw new Error("INVALID_ID");
  await ThreadFollow.findOneAndUpdate(
    { thread: threadId, user: ctx.userId },
    { $setOnInsert: { thread: threadId, user: ctx.userId } },
    { upsert: true, new: true }
  ).catch(() => null);
  return { ok: true };
}

export async function unfollowThread(input: z.infer<typeof FollowInput>) {
  const ctx = await requireAuth();
  const { threadId } = FollowInput.parse(input);
  await ThreadFollow.deleteOne({ thread: threadId, user: ctx.userId });
  return { ok: true };
}

export async function isFollowingThread(threadId: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(threadId)) return false;
  const row = await ThreadFollow.findOne({ thread: threadId, user: ctx.userId }).lean();
  return !!row;
}

// ---------------------------------------------------------------------------
// Mentions
// ---------------------------------------------------------------------------

async function notifyMentions(
  raw: string,
  payload: { title: string; body?: string; url: string; actorId: string }
) {
  const handles = extractMentions(raw);
  if (!handles.length) return;
  // Look up users by name (we don't have a separate handle field). Acceptance
  // criterion: mentions to non-existent users fail silently — no error path.
  const users = await User.find({ name: { $in: handles } })
    .select("_id")
    .lean<{ _id: unknown }[]>();
  for (const u of users) {
    const uid = toId(u._id);
    if (uid === payload.actorId) continue;
    try {
      await dispatchNotification({
        userId: uid,
        type: "message",
        payload,
      });
    } catch {
      /* silent */
    }
  }
}

// ---------------------------------------------------------------------------
// Moderation actions (per-board mods + admins)
// ---------------------------------------------------------------------------

async function requireBoardMod(userId: string, board: string) {
  if (!(await isBoardModerator(userId, board))) throw new Error("FORBIDDEN");
}

async function logModeration(opts: {
  board?: string;
  actor: string;
  action: string;
  targetType: string;
  targetId: string;
  reason?: string;
  meta?: Record<string, unknown>;
}) {
  await ModerationLog.create({
    board: opts.board,
    actor: opts.actor,
    action: opts.action,
    target: { type: opts.targetType, id: opts.targetId },
    reason: opts.reason,
    meta: opts.meta ?? {},
  });
}

const ThreadModInput = z.object({ threadId: z.string().min(1), reason: z.string().max(500).optional() });

export async function modLockThread(input: z.infer<typeof ThreadModInput>) {
  const ctx = await requireAuth();
  const { threadId, reason } = ThreadModInput.parse(input);
  const t = await Thread.findById(threadId);
  if (!t) throw new Error("NOT_FOUND");
  await requireBoardMod(ctx.userId, t.board);
  t.locked = true;
  t.lockedAt = new Date();
  t.lockedBy = new mongoose.Types.ObjectId(ctx.userId);
  await t.save();
  await logModeration({
    board: t.board,
    actor: ctx.userId,
    action: "lock",
    targetType: "thread",
    targetId: threadId,
    reason,
  });
  revalidatePath("/community");
  return { ok: true };
}

export async function modUnlockThread(input: z.infer<typeof ThreadModInput>) {
  const ctx = await requireAuth();
  const { threadId, reason } = ThreadModInput.parse(input);
  const t = await Thread.findById(threadId);
  if (!t) throw new Error("NOT_FOUND");
  await requireBoardMod(ctx.userId, t.board);
  t.locked = false;
  await t.save();
  await logModeration({
    board: t.board,
    actor: ctx.userId,
    action: "unlock",
    targetType: "thread",
    targetId: threadId,
    reason,
  });
  revalidatePath("/community");
  return { ok: true };
}

export async function modPinThread(input: z.infer<typeof ThreadModInput>) {
  const ctx = await requireAuth();
  const { threadId, reason } = ThreadModInput.parse(input);
  const t = await Thread.findById(threadId);
  if (!t) throw new Error("NOT_FOUND");
  await requireBoardMod(ctx.userId, t.board);
  t.pinned = true;
  t.pinnedAt = new Date();
  await t.save();
  await logModeration({
    board: t.board,
    actor: ctx.userId,
    action: "pin",
    targetType: "thread",
    targetId: threadId,
    reason,
  });
  revalidatePath("/community");
  return { ok: true };
}

export async function modUnpinThread(input: z.infer<typeof ThreadModInput>) {
  const ctx = await requireAuth();
  const { threadId, reason } = ThreadModInput.parse(input);
  const t = await Thread.findById(threadId);
  if (!t) throw new Error("NOT_FOUND");
  await requireBoardMod(ctx.userId, t.board);
  t.pinned = false;
  await t.save();
  await logModeration({
    board: t.board,
    actor: ctx.userId,
    action: "unpin",
    targetType: "thread",
    targetId: threadId,
    reason,
  });
  revalidatePath("/community");
  return { ok: true };
}

export async function modRemoveThread(input: z.infer<typeof ThreadModInput>) {
  const ctx = await requireAuth();
  const { threadId, reason } = ThreadModInput.parse(input);
  const t = await Thread.findById(threadId);
  if (!t) throw new Error("NOT_FOUND");
  await requireBoardMod(ctx.userId, t.board);
  t.removed = true;
  t.removedAt = new Date();
  t.removedBy = new mongoose.Types.ObjectId(ctx.userId);
  t.removedReason = reason;
  await t.save();
  await logModeration({
    board: t.board,
    actor: ctx.userId,
    action: "remove",
    targetType: "thread",
    targetId: threadId,
    reason,
  });
  revalidatePath("/community");
  return { ok: true };
}

const CommentModInput = z.object({
  commentId: z.string().min(1),
  reason: z.string().max(500).optional(),
});

export async function modRemoveComment(input: z.infer<typeof CommentModInput>) {
  const ctx = await requireAuth();
  const { commentId, reason } = CommentModInput.parse(input);
  const c = await ThreadComment.findById(commentId);
  if (!c) throw new Error("NOT_FOUND");
  const t = await Thread.findById(c.thread).select("board");
  if (!t) throw new Error("NOT_FOUND");
  await requireBoardMod(ctx.userId, t.board);
  c.removed = true;
  c.removedAt = new Date();
  c.removedBy = new mongoose.Types.ObjectId(ctx.userId);
  await c.save();
  if (!c.queued) {
    await Thread.updateOne({ _id: c.thread }, { $inc: { commentsCount: -1 } });
  }
  await logModeration({
    board: t.board,
    actor: ctx.userId,
    action: "comment.remove",
    targetType: "comment",
    targetId: commentId,
    reason,
  });
  return { ok: true };
}

const BanInput = z.object({
  board: z.enum(BOARDS),
  userId: z.string().min(1),
  reason: z.string().max(500).optional(),
  expiresAt: z.string().datetime().optional(),
});

export async function modBanFromBoard(input: z.infer<typeof BanInput>) {
  const ctx = await requireAuth();
  const { board, userId, reason, expiresAt } = BanInput.parse(input);
  await requireBoardMod(ctx.userId, board);
  await BoardBan.findOneAndUpdate(
    { board, user: userId },
    { $set: { board, user: userId, by: ctx.userId, reason, expiresAt: expiresAt ? new Date(expiresAt) : undefined } },
    { upsert: true, new: true }
  );
  await logModeration({
    board,
    actor: ctx.userId,
    action: "ban-board",
    targetType: "user",
    targetId: userId,
    reason,
  });
  return { ok: true };
}

export async function modShadowBan(input: { userId: string; reason?: string }) {
  const ctx = await requireAuth();
  const u = await User.findById(ctx.userId).select("role").lean<{ role?: Role }>();
  if (u?.role !== "admin") {
    // Per-board mods can also shadow-ban — they can lock content, this is
    // strictly stronger so we require admin for now. Pragmatic.
    throw new Error("FORBIDDEN");
  }
  await User.updateOne(
    { _id: input.userId },
    { $set: { shadowBanned: true, shadowBannedAt: new Date() } }
  );
  await logModeration({
    actor: ctx.userId,
    action: "shadow-ban",
    targetType: "user",
    targetId: input.userId,
    reason: input.reason,
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Mod queue (9.8)
// ---------------------------------------------------------------------------

export async function listQueue(input: { board?: Board } = {}) {
  const ctx = await requireAuth();
  const board = input.board && BOARDS.includes(input.board) ? input.board : undefined;
  if (board) await requireBoardMod(ctx.userId, board);
  else {
    const u = await User.findById(ctx.userId).select("role").lean<{ role?: Role }>();
    if (u?.role !== "admin") throw new Error("FORBIDDEN");
  }

  const tQuery: Record<string, unknown> = { queued: true, removed: { $ne: true } };
  if (board) tQuery.board = board;
  const threads = await Thread.find(tQuery)
    .sort({ createdAt: -1 })
    .limit(50)
    .populate({ path: "author", select: "name email role verified" })
    .lean<(ThreadLean & { author?: UserLean })[]>();

  const cQuery: Record<string, unknown> = { queued: true, removed: { $ne: true } };
  // For comments we filter by board via parent-thread lookup.
  const comments = await ThreadComment.find(cQuery)
    .sort({ createdAt: -1 })
    .limit(50)
    .populate({ path: "author", select: "name email role verified" })
    .populate({ path: "thread", select: "board title" })
    .lean<
      (CommentLean & {
        author?: UserLean;
        thread?: { _id: unknown; board?: Board; title?: string };
      })[]
    >();

  return {
    threads: threads.map((t) => ({
      id: toId(t._id),
      board: t.board ?? "fundraising",
      title: t.title ?? "",
      body: t.body ?? "",
      bodyPreview: t.body ? stripMarkdown(t.body, 280) : "",
      author: t.author
        ? {
            id: toId(t.author._id),
            name: t.author.name ?? "",
            role: t.author.role,
          }
        : null,
      createdAt: t.createdAt,
    })),
    comments: comments
      .filter((c) => !board || c.thread?.board === board)
      .map((c) => ({
        id: toId(c._id),
        threadId: c.thread ? toId(c.thread._id) : "",
        threadTitle: c.thread?.title ?? "",
        board: c.thread?.board ?? "fundraising",
        content: c.content ?? "",
        author: c.author
          ? {
              id: toId(c.author._id),
              name: c.author.name ?? "",
              role: c.author.role,
            }
          : null,
        createdAt: c.createdAt,
      })),
  };
}

const QueueAction = z.object({
  targetType: z.enum(["thread", "comment"]),
  targetId: z.string().min(1),
  decision: z.enum(["approve", "reject"]),
});

export async function resolveQueueItem(input: z.infer<typeof QueueAction>) {
  const ctx = await requireAuth();
  const { targetType, targetId, decision } = QueueAction.parse(input);
  if (!mongoose.Types.ObjectId.isValid(targetId)) throw new Error("INVALID_ID");

  if (targetType === "thread") {
    const t = await Thread.findById(targetId);
    if (!t) throw new Error("NOT_FOUND");
    await requireBoardMod(ctx.userId, t.board);
    if (decision === "approve") {
      t.queued = false;
      t.queuedReason = undefined;
      await t.save();
      // 9.8 false-positive feedback loop: whitelist the author for 30 days.
      await SpamWhitelist.findOneAndUpdate(
        { user: t.author },
        {
          $set: {
            user: t.author,
            grantedBy: ctx.userId,
            expiresAt: new Date(Date.now() + SPAM_WHITELIST_DAYS * 24 * 3600 * 1000),
          },
        },
        { upsert: true }
      );
      await ModerationFlag.updateOne(
        { targetType: "thread", targetId: t._id, status: "open" },
        { $set: { status: "dismissed", resolvedAt: new Date(), resolvedBy: ctx.userId } }
      );
    } else {
      t.queued = false;
      t.removed = true;
      t.removedAt = new Date();
      t.removedBy = new mongoose.Types.ObjectId(ctx.userId);
      await t.save();
      await ModerationFlag.updateOne(
        { targetType: "thread", targetId: t._id, status: "open" },
        { $set: { status: "actioned", resolvedAt: new Date(), resolvedBy: ctx.userId } }
      );
    }
    await logModeration({
      board: t.board,
      actor: ctx.userId,
      action: decision === "approve" ? "approve-queue" : "reject-queue",
      targetType: "thread",
      targetId,
    });
  } else {
    const c = await ThreadComment.findById(targetId);
    if (!c) throw new Error("NOT_FOUND");
    const t = await Thread.findById(c.thread).select("board");
    if (!t) throw new Error("NOT_FOUND");
    await requireBoardMod(ctx.userId, t.board);
    if (decision === "approve") {
      c.queued = false;
      c.queuedReason = undefined;
      await c.save();
      await Thread.updateOne({ _id: c.thread }, { $inc: { commentsCount: 1 } });
      await SpamWhitelist.findOneAndUpdate(
        { user: c.author },
        {
          $set: {
            user: c.author,
            grantedBy: ctx.userId,
            expiresAt: new Date(Date.now() + SPAM_WHITELIST_DAYS * 24 * 3600 * 1000),
          },
        },
        { upsert: true }
      );
      await ModerationFlag.updateOne(
        { targetType: "comment", targetId: c._id, status: "open" },
        { $set: { status: "dismissed", resolvedAt: new Date(), resolvedBy: ctx.userId } }
      );
    } else {
      c.queued = false;
      c.removed = true;
      c.removedAt = new Date();
      c.removedBy = new mongoose.Types.ObjectId(ctx.userId);
      await c.save();
      await ModerationFlag.updateOne(
        { targetType: "comment", targetId: c._id, status: "open" },
        { $set: { status: "actioned", resolvedAt: new Date(), resolvedBy: ctx.userId } }
      );
    }
    await logModeration({
      board: t.board,
      actor: ctx.userId,
      action: decision === "approve" ? "approve-queue" : "reject-queue",
      targetType: "comment",
      targetId,
    });
  }
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Board mod admin & auto-rules
// ---------------------------------------------------------------------------

const PromoteInput = z.object({
  board: z.enum(BOARDS),
  userId: z.string().min(1),
});

export async function adminPromoteBoardMod(input: z.infer<typeof PromoteInput>) {
  const ctx = await requireAuth();
  const u = await User.findById(ctx.userId).select("role").lean<{ role?: Role }>();
  if (u?.role !== "admin") throw new Error("FORBIDDEN");
  const { board, userId } = PromoteInput.parse(input);
  await BoardModerator.findOneAndUpdate(
    { board, user: userId },
    { $set: { board, user: userId, promotedBy: ctx.userId } },
    { upsert: true }
  );
  await logModeration({
    board,
    actor: ctx.userId,
    action: "mod.promoted",
    targetType: "user",
    targetId: userId,
  });
  return { ok: true };
}

export async function adminDemoteBoardMod(input: z.infer<typeof PromoteInput>) {
  const ctx = await requireAuth();
  const u = await User.findById(ctx.userId).select("role").lean<{ role?: Role }>();
  if (u?.role !== "admin") throw new Error("FORBIDDEN");
  const { board, userId } = PromoteInput.parse(input);
  await BoardModerator.deleteOne({ board, user: userId });
  await logModeration({
    board,
    actor: ctx.userId,
    action: "mod.demoted",
    targetType: "user",
    targetId: userId,
  });
  return { ok: true };
}

const RuleInput = z.object({
  board: z.enum(BOARDS),
  pattern: z.string().min(1).max(500),
  flags: z.string().max(8).optional(),
  action: z.enum(["queue", "remove"]).optional(),
  note: z.string().max(200).optional(),
});

export async function adminCreateAutoRule(input: z.infer<typeof RuleInput>) {
  const ctx = await requireAuth();
  const data = RuleInput.parse(input);
  await requireBoardMod(ctx.userId, data.board);
  // Validate regex eagerly so a busted rule never reaches matchAutoRule().
  try {
    new RegExp(data.pattern, data.flags ?? "i");
  } catch {
    throw new Error("INVALID_REGEX");
  }
  const rule = await BoardAutoRule.create({ ...data, createdBy: ctx.userId });
  await logModeration({
    board: data.board,
    actor: ctx.userId,
    action: "auto-rule.created",
    targetType: "rule",
    targetId: toId(rule._id),
    meta: { pattern: data.pattern, flags: data.flags ?? "i", action: data.action ?? "queue" },
  });
  return { id: toId(rule._id) };
}

export async function adminDeleteAutoRule(input: { id: string }) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(input.id)) throw new Error("INVALID_ID");
  const rule = await BoardAutoRule.findById(input.id);
  if (!rule) throw new Error("NOT_FOUND");
  await requireBoardMod(ctx.userId, rule.board);
  await rule.deleteOne();
  await logModeration({
    board: rule.board,
    actor: ctx.userId,
    action: "auto-rule.deleted",
    targetType: "rule",
    targetId: input.id,
  });
  return { ok: true };
}

export async function listAutoRules(board: Board) {
  const ctx = await requireAuth();
  await requireBoardMod(ctx.userId, board);
  const rows = await BoardAutoRule.find({ board })
    .sort({ createdAt: -1 })
    .lean<{ _id: unknown; pattern: string; flags?: string; action?: string; note?: string; enabled?: boolean; createdAt?: Date }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    pattern: r.pattern,
    flags: r.flags ?? "i",
    action: r.action ?? "queue",
    note: r.note ?? "",
    enabled: r.enabled !== false,
    createdAt: r.createdAt,
  }));
}

// ---------------------------------------------------------------------------
// Hot-rank recompute (called by cron)
// ---------------------------------------------------------------------------

export async function recomputeHotRanks(limit = 500) {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const rows = await Thread.find({ createdAt: { $gte: since }, removed: { $ne: true } })
    .select("score createdAt")
    .limit(limit)
    .lean<{ _id: unknown; score?: number; createdAt?: Date }[]>();
  let updated = 0;
  for (const r of rows) {
    const rank = hotRank(r.score ?? 0, r.createdAt ?? new Date());
    await Thread.updateOne({ _id: r._id }, { $set: { hotRank: rank } });
    updated++;
  }
  return { updated };
}

// ---------------------------------------------------------------------------
// Quick fan-out helper used by the AMA host digest cron (9.9)
// ---------------------------------------------------------------------------

export async function notifyUpcomingAmas() {
  const now = new Date();
  const soon = new Date(now.getTime() + 60 * 60 * 1000);
  // AMAs whose end is within ~1h of now (we don't track a separate start time).
  const upcoming = await Thread.find({
    kind: "ama",
    amaEndsAt: { $gte: now, $lte: soon },
    queued: { $ne: true },
    removed: { $ne: true },
  })
    .populate({ path: "author", select: "_id name" })
    .lean<{ _id: unknown; title?: string; author?: { _id?: unknown; name?: string } }[]>();
  let sent = 0;
  for (const t of upcoming) {
    const hostId = t.author?._id ? toId(t.author._id) : null;
    if (!hostId) continue;
    try {
      await dispatchNotification({
        userId: hostId,
        type: "message",
        payload: {
          title: `Your AMA "${t.title}" goes live in 1 hour`,
          body: "Prep your answers — questions are open already.",
          url: `/community?thread=${toId(t._id)}`,
        },
      });
      sent++;
    } catch {
      /* silent */
    }
  }
  return { sent };
}

// ---------------------------------------------------------------------------
// Misc helpers for the UI
// ---------------------------------------------------------------------------

export async function getThreadById(threadId: string) {
  await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(threadId)) return null;
  const t = await Thread.findOne({ _id: threadId, removed: { $ne: true }, queued: { $ne: true } })
    .populate({ path: "author", select: "name avatarUrl role verified" })
    .lean<ThreadLean & { author?: UserLean }>();
  if (!t) return null;
  return {
    id: toId(t._id),
    board: (t.board ?? "fundraising") as Board,
    kind: t.kind ?? "discussion",
    title: t.title ?? "",
    body: t.body ?? "",
    bodyHtml: t.body ? renderMarkdown(t.body) : "",
    score: t.score ?? 0,
    commentsCount: t.commentsCount ?? 0,
    amaEndsIn: t.amaEndsAt ? formatEndsIn(t.amaEndsAt) : null,
    isAma: t.kind === "ama" && (!t.amaEndsAt || t.amaEndsAt > new Date()),
    timeAgo: t.createdAt ? timeAgo(t.createdAt) : "",
    edited: !!t.edited,
    locked: !!t.locked,
    pinned: !!t.pinned,
    hasAcceptedAnswer: !!t.acceptedAnswer,
    acceptedAnswerId: t.acceptedAnswer ? toId(t.acceptedAnswer) : null,
    author: t.author
      ? {
          id: toId(t.author._id),
          name: t.author.name ?? "Member",
          avatarUrl: t.author.avatarUrl,
          role: t.author.role,
          verified: !!t.author.verified,
        }
      : null,
  };
}

