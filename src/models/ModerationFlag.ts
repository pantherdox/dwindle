import { Schema, models, model } from "mongoose";

// Records AI-moderation results. We flag, never block (false positives kill UX),
// so the admin queue surfaces these for human review.
const ModerationFlagSchema = new Schema(
  {
    targetType: {
      type: String,
      enum: ["post", "comment", "message", "startup", "thread"],
      required: true,
      index: true,
    },
    targetId: { type: Schema.Types.ObjectId, required: true, index: true },
    targetAuthor: { type: Schema.Types.ObjectId, ref: "User", index: true },
    provider: { type: String, default: "openai" },
    categories: { type: [String], default: [] },
    score: Number,
    rawResult: { type: Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ["open", "dismissed", "actioned"],
      default: "open",
      index: true,
    },
    resolvedAt: Date,
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    snapshot: String,
  },
  { timestamps: true }
);

ModerationFlagSchema.index({ targetType: 1, targetId: 1 }, { unique: true });
ModerationFlagSchema.index({ status: 1, createdAt: -1 });

export const ModerationFlag =
  models.ModerationFlag || model("ModerationFlag", ModerationFlagSchema);
