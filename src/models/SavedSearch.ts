import { Schema, models, model } from "mongoose";

// Phase 10.4 — A SavedSearch is an Investor-Pro feature: a stored startup
// query (free-text + filters) that the user can revisit, and that the
// `/api/cron/deal-alerts` scanner uses to email + bell-notify when a new
// matching startup lands.
//
// `kind` is hard-coded to "startups" today since that's the only deal-alert
// surface the PRD calls out, but it's kept as a column so the same shape can
// power "saved people searches", "saved news searches" later without a
// migration.
//
// `lastAlertedAt` is the cron's watermark — every run scans startups created
// after this time and bumps it on success. If the watermark is null we seed it
// to now to avoid backfilling an alert for every legacy startup the first time
// the user saves a search.
const SavedSearchSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, required: true },
    kind: {
      type: String,
      enum: ["startups", "people", "news"],
      default: "startups",
    },
    query: { type: String, default: "" },
    filters: {
      sector: String,
      stage: String,
      geography: String,
      verifiedOnly: { type: Boolean, default: false },
      raisingOnly: { type: Boolean, default: false },
    },
    alertsEnabled: { type: Boolean, default: true },
    lastAlertedAt: { type: Date, default: () => new Date() },
  },
  { timestamps: true }
);
SavedSearchSchema.index({ user: 1, createdAt: -1 });

export const SavedSearch = models.SavedSearch || model("SavedSearch", SavedSearchSchema);
