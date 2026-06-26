import mongoose, { Schema, models, model } from "mongoose";

const PostSchema = new Schema(
  {
    author: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    startup: { type: Schema.Types.ObjectId, ref: "Startup", index: true },
    content: { type: String, required: true },
    mediaUrl: String,
    mediaType: { type: String, enum: ["image", "video", "deck"] },
    hashtags: { type: [String], index: true },
    reactionsCount: { type: Number, default: 0 },
    commentsCount: { type: Number, default: 0 },
    interestedCount: { type: Number, default: 0 },
    backedCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Phase 10.2 — Posts index. The 90-day rolling-window guard happens at query
// time (server/search/scoped.ts) not at index time — we want the full corpus
// preserved for later analytics. Content beats hashtags 2:1 so a literal phrase
// match wins.
PostSchema.index(
  { content: "text", hashtags: "text" },
  { weights: { content: 4, hashtags: 2 }, name: "post_search_v1" }
);
PostSchema.index({ createdAt: -1 });

const CommentSchema = new Schema(
  {
    post: { type: Schema.Types.ObjectId, ref: "Post", required: true, index: true },
    author: { type: Schema.Types.ObjectId, ref: "User", required: true },
    content: { type: String, required: true },
  },
  { timestamps: true }
);

const ReactionSchema = new Schema(
  {
    post: { type: Schema.Types.ObjectId, ref: "Post", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: { type: String, enum: ["like", "interested", "backed", "insightful"], default: "like" },
  },
  { timestamps: true }
);
ReactionSchema.index({ post: 1, user: 1, kind: 1 }, { unique: true });

export const Post = models.Post || model("Post", PostSchema);
export const Comment = models.Comment || model("Comment", CommentSchema);
export const Reaction = models.Reaction || model("Reaction", ReactionSchema);
