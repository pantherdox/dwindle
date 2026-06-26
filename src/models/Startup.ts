import mongoose, { Schema, models, model } from "mongoose";

const MilestoneSchema = new Schema(
  {
    title: { type: String, required: true },
    description: String,
    targetDate: Date,
    status: { type: String, enum: ["planned", "in-progress", "achieved"], default: "planned" },
    achievedAt: Date,
    verifiedByInvestors: { type: Number, default: 0 },
    proofUrl: String,
  },
  { timestamps: true }
);

const StartupSchema = new Schema(
  {
    name: { type: String, required: true, index: true },
    tagline: String,
    description: String,
    logoUrl: String,
    coverUrl: String,
    sector: { type: String, index: true },
    stage: {
      type: String,
      enum: ["idea", "pre-seed", "seed", "series-a", "series-b", "series-c+", "growth"],
      default: "idea",
      index: true,
    },
    geography: String,
    teamSize: Number,
    foundedYear: Number,
    founders: [{ type: Schema.Types.ObjectId, ref: "User" }],
    owner: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },

    askAmount: Number,
    valuationCap: Number,
    roundType: String,
    pitchDeckUrl: String,

    visibility: {
      type: String,
      enum: ["public", "investor-only", "unlisted"],
      default: "public",
      index: true,
    },
    verified: { type: Boolean, default: false },

    problem: String,
    solution: String,
    traction: [String],
    highlights: [{ title: String, description: String }],

    milestones: [MilestoneSchema],

    views: { type: Number, default: 0 },
    interestedCount: { type: Number, default: 0 },
    savesCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

// Phase 10.2 — weighted text index. Name beats tagline beats everything else
// so an exact-name lookup wins (acceptance criterion: "Search for an exact
// startup name returns it as the #1 result"). description carries the rest of
// the surface area but only at weight 1.
StartupSchema.index(
  { name: "text", tagline: "text", sector: "text", stage: "text", geography: "text", description: "text" },
  {
    weights: { name: 8, tagline: 4, sector: 2, stage: 1, geography: 1, description: 1 },
    name: "startup_search_v1",
  }
);
StartupSchema.index({ visibility: 1, sector: 1, stage: 1 });
// Phase 10.7 — fresh-boost uses createdAt directly; the descending index keeps
// the "new this week" cohort cheap to scan during the saved-search alert cron.
StartupSchema.index({ createdAt: -1 });

export const Startup = models.Startup || model("Startup", StartupSchema);
