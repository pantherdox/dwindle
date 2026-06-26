import mongoose, { Schema, models, model } from "mongoose";

// Phase 8.1 — Each News item carries provenance for dedupe (`urlHash`,
// `titleHash`) and tagging for personalisation (`tags`, `geo`).
const NewsSchema = new Schema(
  {
    title: { type: String, required: true },
    summary: String,
    source: String,
    sourceUrl: String,
    sourceId: { type: Schema.Types.ObjectId, ref: "NewsSource" },
    imageUrl: String,
    category: {
      type: String,
      enum: ["funding", "policy", "deep-tech", "india", "global", "opinion", "editorial"],
      index: true,
    },
    sector: String,
    tags: { type: [String], default: [], index: true },
    geo: { type: String, enum: ["india", "global"], default: "global", index: true },
    isFeatured: { type: Boolean, default: false },
    isEditorial: { type: Boolean, default: false },
    author: String,
    readMinutes: Number,
    publishedAt: { type: Date, default: Date.now, index: true },
    // Dedupe keys — both populated on ingest. `urlHash` is the strict key;
    // `titleHash` is the fuzzy fallback (normalised, lowercased title).
    urlHash: { type: String, index: true, sparse: true },
    titleHash: { type: String, index: true, sparse: true },
  },
  { timestamps: true }
);

NewsSchema.index({ urlHash: 1 }, { unique: true, sparse: true });
NewsSchema.index({ publishedAt: -1, geo: 1 });
NewsSchema.index({ tags: 1, publishedAt: -1 });
// Phase 10.2 — News search index. Title is the strongest signal, summary fills
// in the long tail, tags supply structured topicality.
NewsSchema.index(
  { title: "text", summary: "text", tags: "text" },
  { weights: { title: 8, summary: 2, tags: 2 }, name: "news_search_v1" }
);

// Phase 8.1 — operator-controlled list of RSS sources to poll.
const NewsSourceSchema = new Schema(
  {
    name: { type: String, required: true, unique: true },
    url: { type: String, required: true },
    category: {
      type: String,
      enum: ["funding", "policy", "deep-tech", "india", "global", "opinion", "editorial"],
      default: "global",
    },
    geo: { type: String, enum: ["india", "global"], default: "global" },
    isActive: { type: Boolean, default: true },
    lastPolledAt: Date,
    lastError: String,
  },
  { timestamps: true }
);

// Phase 8.2 — funding rounds, populated by the scraper or manual admin entry.
const FundingTickerSchema = new Schema(
  {
    company: { type: String, required: true },
    amount: String,
    amountUsd: Number,
    round: String,
    sector: String,
    geo: { type: String, enum: ["india", "global"], default: "global" },
    sourceUrl: String,
    isManual: { type: Boolean, default: false },
    publishedAt: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

FundingTickerSchema.index({ publishedAt: -1 });

// Phase 8.3 — pre-computed weekly leaderboard. One doc per ISO week.
const WeeklyLeaderboardSchema = new Schema(
  {
    weekKey: { type: String, required: true, unique: true, index: true },
    weekStart: { type: Date, required: true },
    weekEnd: { type: Date, required: true },
    entries: [
      {
        rank: Number,
        company: String,
        amount: String,
        amountUsd: Number,
        round: String,
        sector: String,
        geo: String,
      },
    ],
  },
  { timestamps: true }
);

// Phase 8.4 — editorial pieces. Lives alongside News but with explicit
// state machine + scheduling.
const EditorialPieceSchema = new Schema(
  {
    title: { type: String, required: true },
    subtitle: String,
    heroImageUrl: String,
    body: { type: String, required: true },
    tags: { type: [String], default: [] },
    geo: { type: String, enum: ["india", "global"], default: "global" },
    author: { type: Schema.Types.ObjectId, ref: "User" },
    authorName: String,
    status: {
      type: String,
      enum: ["draft", "scheduled", "published"],
      default: "draft",
      index: true,
    },
    publishAt: { type: Date, index: true },
    publishedAt: Date,
    slug: { type: String, unique: true, sparse: true, index: true },
  },
  { timestamps: true }
);

// Phase 8.5 — newsletter subscriptions. `unsubscribeToken` is single-use,
// signed at issue, validated on the unsubscribe endpoint.
const NewsletterSubscriptionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", index: true, sparse: true },
    email: { type: String, required: true, lowercase: true, unique: true, index: true },
    name: String,
    frequency: { type: String, enum: ["weekly", "off"], default: "weekly" },
    sectors: { type: [String], default: [] },
    geos: { type: [String], default: [] },
    resendContactId: String,
    unsubscribeToken: { type: String, required: true, index: true },
    subscribedAt: { type: Date, default: Date.now },
    unsubscribedAt: Date,
    lastSentAt: Date,
  },
  { timestamps: true }
);

// Phase 8.7 — community spotlights. One spotlight per role per week,
// enforced by `(role, weekKey)` unique index.
const SpotlightSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: {
      type: String,
      enum: ["founder", "investor", "lawyer", "ca"],
      required: true,
    },
    weekKey: { type: String, required: true },
    blurb: String,
    promotedBy: { type: Schema.Types.ObjectId, ref: "User" },
    startsAt: { type: Date, default: Date.now },
    endsAt: { type: Date, required: true, index: true },
  },
  { timestamps: true }
);

SpotlightSchema.index({ role: 1, weekKey: 1 }, { unique: true });
SpotlightSchema.index({ endsAt: 1 });

export const News = models.News || model("News", NewsSchema);
export const NewsSource = models.NewsSource || model("NewsSource", NewsSourceSchema);
export const FundingTicker = models.FundingTicker || model("FundingTicker", FundingTickerSchema);
export const WeeklyLeaderboard =
  models.WeeklyLeaderboard || model("WeeklyLeaderboard", WeeklyLeaderboardSchema);
export const EditorialPiece =
  models.EditorialPiece || model("EditorialPiece", EditorialPieceSchema);
export const NewsletterSubscription =
  models.NewsletterSubscription ||
  model("NewsletterSubscription", NewsletterSubscriptionSchema);
export const Spotlight = models.Spotlight || model("Spotlight", SpotlightSchema);
