import { Schema, models, model } from "mongoose";

// ---- Threads ---------------------------------------------------------------
//
// Phase 9 thread model. Beyond the original `title/body/author/score`, this
// schema also carries the per-board moderation state (locked, pinned, removed)
// and an `edited` indicator so we can show "(edited)" without persisting the
// full history. The 15-minute soft edit window is enforced in the server
// action, not the schema.
const ThreadSchema = new Schema(
  {
    board: {
      type: String,
      enum: ["fundraising", "legal", "finance", "growth", "product", "hiring"],
      required: true,
      index: true,
    },
    kind: { type: String, enum: ["question", "discussion", "ama", "poll"], default: "discussion" },
    title: { type: String, required: true },
    body: String,
    author: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },

    score: { type: Number, default: 0, index: true },
    hotRank: { type: Number, default: 0, index: true },
    upvotes: { type: Number, default: 0 },
    downvotes: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },

    amaEndsAt: Date,

    // 9.1 edit indicator. `edited` flips on the first late edit (after 15m).
    edited: { type: Boolean, default: false },
    editedAt: Date,

    // 9.7 moderation state.
    locked: { type: Boolean, default: false },
    lockedAt: Date,
    lockedBy: { type: Schema.Types.ObjectId, ref: "User" },
    pinned: { type: Boolean, default: false, index: true },
    pinnedAt: Date,
    removed: { type: Boolean, default: false, index: true },
    removedAt: Date,
    removedBy: { type: Schema.Types.ObjectId, ref: "User" },
    removedReason: String,

    // 9.8 mod queue: a thread can be auto-held instead of removed if our spam
    // classifier scores it above threshold. `queued` hides it from public
    // listings until a moderator approves (or rejects).
    queued: { type: Boolean, default: false, index: true },
    queuedReason: String,
    queuedScore: Number,

    // 9.10 cached author role for verified-only filtering. Denormalised on
    // create — verification status changes refresh in a background sweep.
    authorRole: { type: String, index: true },
    authorVerified: { type: Boolean, default: false, index: true },

    // 9.10 marks a Q&A thread that has an accepted answer (comment id pinned
    // by the OP). Used for the "has-accepted-answer" search filter.
    acceptedAnswer: { type: Schema.Types.ObjectId, ref: "ThreadComment" },
  },
  { timestamps: true }
);
// Atlas text index used by 9.10. On non-Atlas installs Mongo silently treats
// $search as a no-op, so callers fall back to regex.
ThreadSchema.index({ title: "text", body: "text" });
ThreadSchema.index({ board: 1, pinned: -1, hotRank: -1 });

const ThreadVoteSchema = new Schema(
  {
    thread: { type: Schema.Types.ObjectId, ref: "Thread", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    dir: { type: Number, enum: [1, -1], required: true },
  },
  { timestamps: true }
);
ThreadVoteSchema.index({ thread: 1, user: 1 }, { unique: true });

// ---- Comments --------------------------------------------------------------
//
// 9.3 — up to 3 levels of nesting. `depth` is denormalised on create so we can
// reject a 4th-level reply with a cheap field check. `parent` is null for
// top-level comments. The 9.4 AMA host restriction reads `parent: null` to
// decide whether the writer must be the OP during the window.
const ThreadCommentSchema = new Schema(
  {
    thread: { type: Schema.Types.ObjectId, ref: "Thread", required: true, index: true },
    parent: { type: Schema.Types.ObjectId, ref: "ThreadComment", default: null, index: true },
    depth: { type: Number, default: 0, min: 0, max: 2 },
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
    content: { type: String, required: true },

    score: { type: Number, default: 0 },
    upvotes: { type: Number, default: 0 },
    downvotes: { type: Number, default: 0 },

    removed: { type: Boolean, default: false, index: true },
    removedAt: Date,
    removedBy: { type: Schema.Types.ObjectId, ref: "User" },

    queued: { type: Boolean, default: false, index: true },
    queuedReason: String,

    edited: { type: Boolean, default: false },
    editedAt: Date,
  },
  { timestamps: true }
);
ThreadCommentSchema.index({ thread: 1, createdAt: 1 });

const CommentVoteSchema = new Schema(
  {
    comment: { type: Schema.Types.ObjectId, ref: "ThreadComment", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    dir: { type: Number, enum: [1, -1], required: true },
  },
  { timestamps: true }
);
CommentVoteSchema.index({ comment: 1, user: 1 }, { unique: true });

// ---- Polls -----------------------------------------------------------------
//
// 9.5 — a Poll is 1:1 with a Thread (kind === "poll"). Vote counts live on the
// option subdoc so we can `$inc options.$.votes` atomically. `voters` is the
// set of users who already voted (one-vote-per-user, unless `allowMulti`).
const PollOptionSchema = new Schema(
  {
    label: { type: String, required: true },
    votes: { type: Number, default: 0 },
  },
  { _id: true }
);
const PollSchema = new Schema(
  {
    thread: { type: Schema.Types.ObjectId, ref: "Thread", required: true, unique: true, index: true },
    options: { type: [PollOptionSchema], default: [] },
    closesAt: { type: Date, required: true },
    allowMulti: { type: Boolean, default: false },
    totalVotes: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Per-(poll, user, option) row. Composite uniqueness prevents double-voting.
// When `allowMulti` is false the user can have at most ONE such row; when true
// they can have one per option (still one per (user, option)).
const PollVoteSchema = new Schema(
  {
    poll: { type: Schema.Types.ObjectId, ref: "Poll", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    option: { type: Schema.Types.ObjectId, required: true },
  },
  { timestamps: true }
);
PollVoteSchema.index({ poll: 1, user: 1, option: 1 }, { unique: true });

// ---- Follow ----------------------------------------------------------------
//
// 9.9 — opt-in thread follows. A row here means "notify me when this thread
// gets a new comment". Author auto-follows on create.
const ThreadFollowSchema = new Schema(
  {
    thread: { type: Schema.Types.ObjectId, ref: "Thread", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
  },
  { timestamps: true }
);
ThreadFollowSchema.index({ thread: 1, user: 1 }, { unique: true });

// ---- Moderation -----------------------------------------------------------
//
// 9.7 — per-board moderators. A user can moderate any subset of boards. Admins
// implicitly moderate every board (checked in the action layer, not here).
const BoardModeratorSchema = new Schema(
  {
    board: { type: String, required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    promotedBy: { type: Schema.Types.ObjectId, ref: "User" },
  },
  { timestamps: true }
);
BoardModeratorSchema.index({ board: 1, user: 1 }, { unique: true });

const ModerationLogSchema = new Schema(
  {
    board: { type: String, index: true },
    actor: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    action: {
      type: String,
      enum: [
        "lock",
        "unlock",
        "pin",
        "unpin",
        "remove",
        "restore",
        "ban-board",
        "unban-board",
        "shadow-ban",
        "approve-queue",
        "reject-queue",
        "auto-rule.created",
        "auto-rule.deleted",
        "mod.promoted",
        "mod.demoted",
        "comment.remove",
        "comment.restore",
      ],
      required: true,
    },
    target: {
      type: { type: String, required: true },
      id: { type: Schema.Types.ObjectId, required: true },
    },
    reason: String,
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
ModerationLogSchema.index({ board: 1, createdAt: -1 });

// 9.7 — board-scoped auto-mod rules. Each rule is a regex matched against
// title/body/content on every new submission. Match → routed to mod queue.
const BoardAutoRuleSchema = new Schema(
  {
    board: { type: String, required: true, index: true },
    pattern: { type: String, required: true },
    flags: { type: String, default: "i" },
    action: { type: String, enum: ["queue", "remove"], default: "queue" },
    note: String,
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    enabled: { type: Boolean, default: true },
  },
  { timestamps: true }
);

// 9.7 — per-board bans. A row here means the user cannot post in `board`.
const BoardBanSchema = new Schema(
  {
    board: { type: String, required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    by: { type: Schema.Types.ObjectId, ref: "User" },
    reason: String,
    expiresAt: Date,
  },
  { timestamps: true }
);
BoardBanSchema.index({ board: 1, user: 1 }, { unique: true });

// 9.8 — false-positive whitelist. After a moderator approves a queued post,
// the author is exempt from the AI classifier for N days so legitimate users
// aren't repeatedly trapped by the same false positive.
const SpamWhitelistSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    grantedBy: { type: Schema.Types.ObjectId, ref: "User" },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

export const Thread = models.Thread || model("Thread", ThreadSchema);
export const ThreadVote = models.ThreadVote || model("ThreadVote", ThreadVoteSchema);
export const ThreadComment = models.ThreadComment || model("ThreadComment", ThreadCommentSchema);
export const CommentVote = models.CommentVote || model("CommentVote", CommentVoteSchema);
export const Poll = models.Poll || model("Poll", PollSchema);
export const PollVote = models.PollVote || model("PollVote", PollVoteSchema);
export const ThreadFollow = models.ThreadFollow || model("ThreadFollow", ThreadFollowSchema);
export const BoardModerator = models.BoardModerator || model("BoardModerator", BoardModeratorSchema);
export const ModerationLog = models.ModerationLog || model("ModerationLog", ModerationLogSchema);
export const BoardAutoRule = models.BoardAutoRule || model("BoardAutoRule", BoardAutoRuleSchema);
export const BoardBan = models.BoardBan || model("BoardBan", BoardBanSchema);
export const SpamWhitelist = models.SpamWhitelist || model("SpamWhitelist", SpamWhitelistSchema);
