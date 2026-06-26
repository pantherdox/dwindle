import mongoose, { Schema, models, model } from "mongoose";

// Phase 7 — Billing-layer models.
//
// Subscription: a user's relationship to a plan. One active row per user; old
// rows become `cancelled`. The User doc carries a denormalised cache of the
// current plan; this collection is the source of truth.
//
// WebhookEvent: idempotency log. Every incoming Stripe/Razorpay event is
// recorded by its provider-side event ID before handling; a duplicate delivery
// is detected and ignored. Acceptance criterion 4.
const SubscriptionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    provider: { type: String, enum: ["stripe", "razorpay"], required: true },
    // Provider-side IDs. Razorpay calls them "subscription_id"; Stripe is
    // `sub_...`. We never inspect the value, only round-trip it.
    providerSubscriptionId: { type: String, required: true, unique: true, index: true },
    providerPlanId: String,
    providerCustomerId: String,
    plan: {
      type: String,
      enum: ["founder-pro", "investor-pro", "consultant-pro", "enterprise"],
      required: true,
    },
    status: {
      type: String,
      enum: ["trialing", "active", "past_due", "cancelled", "incomplete"],
      default: "incomplete",
      index: true,
    },
    currency: { type: String, default: "USD" },
    amount: Number, // smallest unit
    interval: { type: String, enum: ["month", "year"], default: "month" },
    trialEndsAt: Date,
    currentPeriodStart: Date,
    currentPeriodEnd: Date,
    cancelAtPeriodEnd: { type: Boolean, default: false },
    cancelledAt: Date,
    // 7.9 — dunning state. `dunningAttempts` increments on each failed retry.
    // After 3, we auto-downgrade and flip the user's cache to `free`.
    dunningAttempts: { type: Number, default: 0 },
    lastInvoiceFailureAt: Date,
    couponCode: String,
  },
  { timestamps: true }
);

// 7.2 — idempotency for webhooks. The unique index is what enforces
// "processed at most once".
const WebhookEventSchema = new Schema(
  {
    provider: { type: String, enum: ["stripe", "razorpay"], required: true, index: true },
    providerEventId: { type: String, required: true },
    type: String,
    processedAt: { type: Date, default: Date.now },
    payload: { type: Schema.Types.Mixed },
  },
  { timestamps: true }
);
WebhookEventSchema.index({ provider: 1, providerEventId: 1 }, { unique: true });

// 7.5 — promoted listings. A startup pays for a window of days; while
// `now` is inside [startsAt, endsAt], the listing gets a "Sponsored" badge and
// a rank boost in Explore.
const PromotionSchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    purchasedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    provider: { type: String, enum: ["stripe", "razorpay"], required: true },
    providerPaymentId: String,
    status: {
      type: String,
      enum: ["pending", "active", "expired", "refunded"],
      default: "pending",
      index: true,
    },
    amountPaid: Number,
    currency: { type: String, default: "USD" },
    startsAt: { type: Date, required: true, index: true },
    endsAt: { type: Date, required: true, index: true },
    days: Number,
  },
  { timestamps: true }
);
PromotionSchema.index({ status: 1, endsAt: 1 });
PromotionSchema.index({ startup: 1, status: 1 });

// 7.7 — coupon / promo code.
//
// `kind: "percent"` discounts a percentage off the first N billing cycles.
// `kind: "free-months"` skips charging entirely for `freeMonths` cycles
// (PRD §12 mitigation: "Offer free Consultant Pro for first 6 months").
const CouponSchema = new Schema(
  {
    code: { type: String, required: true, unique: true, uppercase: true, index: true },
    kind: { type: String, enum: ["percent", "free-months"], required: true },
    percentOff: Number,
    freeMonths: Number,
    appliesTo: {
      type: [String],
      enum: ["founder-pro", "investor-pro", "consultant-pro", "enterprise"],
      default: [],
    },
    maxRedemptions: Number,
    redeemed: { type: Number, default: 0 },
    expiresAt: Date,
    active: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

// 7.3 — gate-hit funnel event. Recorded server-side every time
// `requirePlan` blocks an action or the PaywallCTA renders for a non-eligible
// user. Phase 14 will read this for the conversion funnel.
const GateHitSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", index: true },
    feature: { type: String, required: true, index: true },
    currentPlan: String,
    requiredPlans: [String],
    surface: String, // "ui" | "action"
    createdAt: { type: Date, default: Date.now, index: true },
  },
  { _id: false, timestamps: false }
);

const GateHitDoc = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", index: true },
    feature: { type: String, required: true, index: true },
    currentPlan: String,
    requiredPlans: [String],
    surface: { type: String, enum: ["ui", "action"], default: "ui" },
  },
  { timestamps: true }
);
void GateHitSchema;

export const Subscription =
  models.Subscription || model("Subscription", SubscriptionSchema);
export const WebhookEvent =
  models.WebhookEvent || model("WebhookEvent", WebhookEventSchema);
export const Promotion = models.Promotion || model("Promotion", PromotionSchema);
export const Coupon = models.Coupon || model("Coupon", CouponSchema);
export const GateHit = models.GateHit || model("GateHit", GateHitDoc);

export type SubscriptionDoc = mongoose.InferSchemaType<typeof SubscriptionSchema> & {
  _id: mongoose.Types.ObjectId;
};
