import mongoose, { Schema, models, model } from "mongoose";

const FounderProfile = new Schema(
  {
    headline: String,
    bio: String,
    location: String,
    linkedin: String,
  },
  { _id: false }
);

const InvestorProfile = new Schema(
  {
    firm: String,
    title: String,
    checkSizeMin: Number,
    checkSizeMax: Number,
    sectors: [String],
    stages: [String],
    accredited: { type: Boolean, default: false },
    location: String,
    linkedin: String,
    investorType: {
      type: String,
      enum: ["angel", "vc", "syndicate", "family-office"],
    },
    angellistUrl: String,
  },
  { _id: false }
);

const ConsultantProfile = new Schema(
  {
    specialization: [String],
    barRegistration: String,
    barState: String,
    icaiNumber: String,
    icaiLookupUrl: String,
    yearsExperience: Number,
    pricingFrom: Number,
    bio: String,
    location: String,
    // Phase 6.8: GSTIN is reused across invoices. Captured once on the
    // consultant profile, surfaced on every issued invoice.
    gstin: String,
    billingAddress: String,
    // Aggregated rating across all completed engagements (Phase 6.5).
    avgRating: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    completedBookings: { type: Number, default: 0 },
  },
  { _id: false }
);

const VerificationDocSchema = new Schema(
  {
    type: { type: String, required: true },
    url: { type: String, required: true },
    uploadedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const VerificationSchema = new Schema(
  {
    status: {
      type: String,
      enum: ["none", "pending", "verified", "rejected"],
      default: "none",
      index: true,
    },
    level: {
      type: String,
      enum: ["basic", "enhanced"],
      default: "basic",
    },
    submittedAt: Date,
    reviewedAt: Date,
    reviewedBy: { type: Schema.Types.ObjectId, ref: "User" },
    rejectionReason: String,
    docs: { type: [VerificationDocSchema], default: [] },
    // Free-form per-role fields (DPIIT number, GST, Bar Council reg #, ICAI #, etc.)
    fields: { type: Schema.Types.Mixed, default: {} },
    autoCheck: {
      provider: String,
      status: {
        type: String,
        enum: ["passed", "failed", "pending", "unavailable"],
      },
      ref: String,
      checkedAt: Date,
    },
  },
  { _id: false }
);

// Phase 7 — Billing identity.
//
// `country` is set at signup and routes the user to Stripe (default) or
// Razorpay (`IN`). It is the only input to provider selection — never branch
// on currency or another proxy. Customer/account IDs are cached on the user so
// we don't have to look them up on every charge.
//
// `plan` + `planStatus` are denormalised from the active Subscription so the
// hot-path feature gate (`requirePlan`) is a single field read. The
// authoritative state lives on the Subscription doc; webhooks update both.
const BillingSchema = new Schema(
  {
    country: { type: String, default: "US" },
    stripeCustomerId: String,
    razorpayCustomerId: String,
    // Pros only — destination accounts for marketplace payouts (Phase 7.4).
    stripeAccountId: String,
    razorpayAccountId: String,
    payoutsEnabled: { type: Boolean, default: false },
    // Cached plan state. Source of truth is the Subscription doc.
    plan: {
      type: String,
      enum: ["free", "founder-pro", "investor-pro", "consultant-pro", "enterprise"],
      default: "free",
      index: true,
    },
    planStatus: {
      type: String,
      enum: ["none", "trialing", "active", "past_due", "cancelled", "incomplete"],
      default: "none",
    },
    planExpiresAt: Date,
    cancelAtPeriodEnd: { type: Boolean, default: false },
    // Set during dunning. UI shows a banner; auto-downgrade flips this off.
    inGrace: { type: Boolean, default: false },
    graceEndsAt: Date,
    // 7.7 — referral / promo. Each user gets a single-use code on signup
    // (issued lazily by `getOrCreateReferralCode`). `referredBy` is the code
    // they used at signup, if any.
    referralCode: { type: String, index: true, sparse: true },
    referredBy: String,
    // 7.7 — used to ensure a single 14-day trial per user across plans.
    trialUsed: { type: Boolean, default: false },
  },
  { _id: false }
);

const UserSchema = new Schema(
  {
    email: { type: String, required: true, unique: true, lowercase: true, index: true },
    name: { type: String, required: true },
    passwordHash: String,
    avatarUrl: String,
    role: {
      type: String,
      enum: ["founder", "investor", "lawyer", "ca", "admin"],
      required: true,
    },
    verified: { type: Boolean, default: false },
    // Phase 7 — billing + subscription cache. See BillingSchema above.
    billing: { type: BillingSchema, default: () => ({}) },
    // Stable identifier for the firm this user belongs to (e.g. "sequoia-india").
    // Used by Phase 5 DDAccess to grant whole-firm access without re-signing
    // an NDA per partner. Investor onboarding may derive this from
    // `investor.firm` (slugified).
    firmId: { type: String, index: true },
    verification: { type: VerificationSchema, default: () => ({}) },
    // Shadow-ban: hides content from public surfacing without telling the user.
    // Set by report-threshold automation or admin action.
    shadowBanned: { type: Boolean, default: false, index: true },
    shadowBannedAt: Date,
    reportCount: { type: Number, default: 0 },
    founder: FounderProfile,
    investor: InvestorProfile,
    consultant: ConsultantProfile,
    // Phase 8.6 — News/feed personalisation. `newsSectors` are tag values
    // that bias the News page ordering; `newsGeo` is the "India / Global"
    // toggle in the design. Independent of `investor.sectors` (deal flow).
    newsSectors: { type: [String], default: [] },
    newsGeo: { type: String, enum: ["india", "global", "both"], default: "both" },
    // Phase 10.5 / 10.7 — explicit personalisation signals. `interestSectors`
    // is the onboarding seed ("3 sectors of interest"); `followedUsers` and
    // `followedStartups` are explicit follow-graph edges used by the ranker.
    // Implicit signals (post reactions, profile views, searches) live in the
    // separate UserSignal collection so they can decay independently.
    interestSectors: { type: [String], default: [], index: true },
    followedUsers: [{ type: Schema.Types.ObjectId, ref: "User" }],
    followedStartups: [{ type: Schema.Types.ObjectId, ref: "Startup" }],
  },
  { timestamps: true }
);

// Phase 10.2 — Users index. Headline/firm/role round out global "people" hits.
// `consultant.specialization` is folded in so a search for "GST" surfaces CAs.
UserSchema.index(
  {
    name: "text",
    "founder.headline": "text",
    "investor.firm": "text",
    "investor.title": "text",
    "consultant.specialization": "text",
    role: "text",
  },
  {
    weights: {
      name: 8,
      "investor.firm": 4,
      "founder.headline": 2,
      "investor.title": 2,
      "consultant.specialization": 2,
      role: 1,
    },
    name: "user_search_v1",
  }
);
UserSchema.index({ role: 1, createdAt: -1 });

export type UserDoc = mongoose.InferSchemaType<typeof UserSchema> & {
  _id: mongoose.Types.ObjectId;
};

export const User = models.User || model("User", UserSchema);
