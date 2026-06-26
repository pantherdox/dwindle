import { Schema, models, model } from "mongoose";

const ReportSchema = new Schema(
  {
    reporter: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    targetType: {
      type: String,
      enum: ["user", "post", "comment", "message", "startup"],
      required: true,
      index: true,
    },
    targetId: { type: Schema.Types.ObjectId, required: true, index: true },
    // For user-targeted reports, denormalize the user being reported so we can
    // count distinct reporters cheaply for the shadow-ban threshold.
    targetUser: { type: Schema.Types.ObjectId, ref: "User", index: true },
    reason: { type: String, required: true, maxlength: 1000 },
    category: {
      type: String,
      enum: ["spam", "harassment", "fraud", "impersonation", "nsfw", "other"],
      default: "other",
    },
    status: {
      type: String,
      enum: ["open", "dismissed", "actioned"],
      default: "open",
      index: true,
    },
    resolvedAt: Date,
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    resolverNote: String,
  },
  { timestamps: true }
);

// Prevent the same reporter from spamming the same target multiple times.
ReportSchema.index(
  { reporter: 1, targetType: 1, targetId: 1 },
  { unique: true }
);
ReportSchema.index({ status: 1, createdAt: -1 });

export const Report = models.Report || model("Report", ReportSchema);
