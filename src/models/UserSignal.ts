import { Schema, models, model } from "mongoose";

// Phase 10.5 — implicit personalisation signals. One row per interaction.
// `weight` is the contribution to the affinity score: reactions weigh more
// than profile views, profile views more than passive sector searches. The
// ranker aggregates per (user, kind, target) on read; nothing is summarised on
// write.
//
// Rows TTL-expire after 90 days so the model only ever reflects recent
// behaviour — matches the "90-day rolling window" the post index also uses.
const UserSignalSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    kind: {
      type: String,
      enum: [
        "post.react",
        "post.view",
        "profile.view",
        "startup.view",
        "sector.search",
        "hashtag.tap",
      ],
      required: true,
    },
    target: { type: String, required: true },
    weight: { type: Number, default: 1 },
  },
  { timestamps: true }
);
UserSignalSchema.index({ user: 1, kind: 1, target: 1 });
// 90-day TTL — drives "recent behaviour" decay without a sweeper job.
UserSignalSchema.index({ createdAt: 1 }, { expireAfterSeconds: 60 * 60 * 24 * 90 });

export const UserSignal = models.UserSignal || model("UserSignal", UserSignalSchema);
