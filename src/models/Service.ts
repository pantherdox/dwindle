import mongoose, { Schema, models, model } from "mongoose";

// === Service package ===
//
// Professional-authored offering with a fixed scope and price. Phase 6.1.
// `pricingModel` enables fixed-price (`durationDays` is the SLA), hourly
// (`price` is the rate, no SLA), or retainer (`price` is the recurring fee,
// `durationDays` is the cycle length).
const ServiceSchema = new Schema(
  {
    professional: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true },
    description: String,
    pricingModel: {
      type: String,
      enum: ["fixed", "hourly", "retainer"],
      default: "fixed",
      index: true,
    },
    price: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    // For fixed-price: the SLA (delivery commitment in days).
    // For retainer: the billing cycle length.
    // For hourly: estimated engagement length, or 0 when N/A.
    durationDays: Number,
    deliverables: { type: [String], default: [] },
    category: { type: String, index: true },
    // Draft services do not surface in browse / search and cannot be booked.
    status: {
      type: String,
      enum: ["draft", "published", "archived"],
      default: "draft",
      index: true,
    },
    publishedAt: Date,
    // Denormalised rating aggregates so service cards do not require a join.
    // 6.5 acceptance: average rating updates within 2 seconds of a new review,
    // so we write these from `submitReview` (not a nightly job).
    avgRating: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    bookingsCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

ServiceSchema.index({ professional: 1, status: 1 });

// === Availability ===
//
// Phase 6.2 — weekly recurring availability + one-off blocks. Each rule is a
// day-of-week (0=Sun … 6=Sat) and a [startMin, endMin] window in the
// professional's stated timezone. Blocked dates remove specific calendar days
// even if the weekly rule says they would be available.
const AvailabilityRuleSchema = new Schema(
  {
    dayOfWeek: { type: Number, min: 0, max: 6, required: true },
    startMinute: { type: Number, min: 0, max: 1440, required: true },
    endMinute: { type: Number, min: 0, max: 1440, required: true },
  },
  { _id: false }
);

const BlockedDateSchema = new Schema(
  { date: { type: String, required: true }, reason: String }, // YYYY-MM-DD
  { _id: false }
);

const AvailabilitySchema = new Schema(
  {
    professional: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      unique: true,
      index: true,
    },
    timezone: { type: String, default: "Asia/Kolkata" },
    slotMinutes: { type: Number, default: 60 },
    rules: { type: [AvailabilityRuleSchema], default: [] },
    blocked: { type: [BlockedDateSchema], default: [] },
    googleCalendarConnected: { type: Boolean, default: false },
    googleAccessToken: String,
    googleRefreshToken: String,
    googleCalendarId: String,
  },
  { timestamps: true }
);

// === Booking ===
//
// Phase 6.3 state machine:
//   requested → accepted → in-progress → delivered → completed
//                       ↘ disputed (from any active state) ↘ resolved
//
// Auto-cancellation: if a `requested` booking is not accepted within
// `autoCancelAt` (48h after creation by default), the booking_auto_cancel cron
// flips it to `cancelled` and refunds the escrow. See Phase 7 wiring.
const BookingSchema = new Schema(
  {
    service: { type: Schema.Types.ObjectId, ref: "Service", required: true, index: true },
    client: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    professional: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: {
      type: String,
      enum: [
        "requested",
        "accepted",
        "in-progress",
        "delivered",
        "completed",
        "cancelled",
        "disputed",
      ],
      default: "requested",
      index: true,
    },
    scheduledFor: Date,
    notes: String,
    // Source can be a direct service booking or a proposal that the founder
    // accepted (Phase 6.4). The proposalId lets us link back for analytics.
    source: { type: String, enum: ["service", "proposal"], default: "service" },
    proposal: { type: Schema.Types.ObjectId, ref: "Proposal" },
    // Pricing snapshot at booking time — service price can change after.
    priceAmount: { type: Number, required: true },
    priceCurrency: { type: String, default: "INR" },
    platformFeeBps: { type: Number, default: 1000 }, // 10% — PRD §6.2: 8–12%
    // Phase 7 will wire actual Stripe Connect IDs. We persist the placeholders
    // so the UI can render escrow status and so completion/refund flows have a
    // stable handle. Funds never sit on Dwindle's balance: destination charges.
    escrowState: {
      type: String,
      enum: ["unfunded", "held", "released", "refunded", "partial-refunded"],
      default: "unfunded",
    },
    stripePaymentIntentId: String,
    stripeTransferId: String,
    // 6.3 auto-cancel: set when status === "requested"; cleared on accept.
    autoCancelAt: { type: Date, index: true },
    acceptedAt: Date,
    startedAt: Date,
    deliveredAt: Date,
    completedAt: Date,
    cancelledAt: Date,
    cancelReason: String,
    // 6.6: every booking gets a private conversation (founder + professional,
    // optionally Dwindle support). Files exchanged inside live on the
    // conversation, not on the user's public profile.
    conversation: { type: Schema.Types.ObjectId, ref: "Conversation" },
    // Quick links back to ratings for read paths.
    clientReview: { type: Schema.Types.ObjectId, ref: "Review" },
    professionalReview: { type: Schema.Types.ObjectId, ref: "Review" },
  },
  { timestamps: true }
);

BookingSchema.index({ client: 1, status: 1, updatedAt: -1 });
BookingSchema.index({ professional: 1, status: 1, updatedAt: -1 });

// === Proposal (Phase 6.4) ===
//
// Founder posts a brief; eligible professionals reply with a quote. Picking
// one auto-creates a Booking. Briefs expire after 7 days (PRD).
const ProposalReplySchema = new Schema(
  {
    professional: { type: Schema.Types.ObjectId, ref: "User", required: true },
    scope: { type: String, required: true },
    price: { type: Number, required: true },
    currency: { type: String, default: "INR" },
    timelineDays: { type: Number, required: true },
    submittedAt: { type: Date, default: Date.now },
    status: {
      type: String,
      enum: ["submitted", "withdrawn", "rejected", "accepted"],
      default: "submitted",
    },
  },
  { _id: true }
);

const ProposalSchema = new Schema(
  {
    client: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true },
    brief: { type: String, required: true },
    category: { type: String, index: true },
    budgetMin: Number,
    budgetMax: Number,
    currency: { type: String, default: "INR" },
    targetRole: { type: String, enum: ["lawyer", "ca", "any"], default: "any" },
    expiresAt: { type: Date, required: true, index: true },
    status: {
      type: String,
      enum: ["open", "awarded", "expired", "cancelled"],
      default: "open",
      index: true,
    },
    replies: { type: [ProposalReplySchema], default: [] },
    awardedTo: { type: Schema.Types.ObjectId, ref: "User" },
    awardedBooking: { type: Schema.Types.ObjectId, ref: "Booking" },
  },
  { timestamps: true }
);

// === Review (Phase 6.5) ===
//
// Both sides rate each other after completion. Reviews are immutable from the
// reviewer's side (can be appealed, not deleted). The aggregate write back to
// the Service / User happens synchronously in `submitReview`.
const ReviewSchema = new Schema(
  {
    booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
    service: { type: Schema.Types.ObjectId, ref: "Service", index: true },
    reviewer: { type: Schema.Types.ObjectId, ref: "User", required: true },
    subject: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    direction: { type: String, enum: ["client-to-pro", "pro-to-client"], required: true },
    rating: { type: Number, min: 1, max: 5, required: true },
    body: { type: String, default: "" },
    appealedAt: Date,
    appealNote: String,
    appealResolved: { type: Boolean, default: false },
  },
  { timestamps: true }
);

ReviewSchema.index({ booking: 1, direction: 1 }, { unique: true });

// === Dispute (Phase 6.7) ===
const DisputeSchema = new Schema(
  {
    booking: {
      type: Schema.Types.ObjectId,
      ref: "Booking",
      required: true,
      unique: true,
      index: true,
    },
    raisedBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    raisedRole: { type: String, enum: ["client", "professional"], required: true },
    reason: { type: String, required: true },
    evidenceUrls: { type: [String], default: [] },
    status: {
      type: String,
      enum: ["open", "investigating", "resolved"],
      default: "open",
      index: true,
    },
    resolution: {
      type: String,
      enum: ["full-refund", "partial-refund", "release-to-professional"],
    },
    resolutionNote: String,
    refundAmount: Number,
    resolvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    resolvedAt: Date,
  },
  { timestamps: true }
);

// === Invoice (Phase 6.8) ===
//
// GST-compliant Indian invoice. The PDF is generated lazily and cached at
// `pdfUrl`; the structured fields live in the doc so we can render and email
// before the PDF render finishes.
const InvoiceLineSchema = new Schema(
  {
    description: String,
    amount: Number,
    sacCode: String, // GST Services Accounting Code
  },
  { _id: false }
);

const InvoiceSchema = new Schema(
  {
    invoiceNumber: { type: String, required: true, unique: true, index: true },
    booking: { type: Schema.Types.ObjectId, ref: "Booking", required: true, index: true },
    professional: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    client: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    issuedAt: { type: Date, default: Date.now },
    currency: { type: String, default: "INR" },
    subtotal: { type: Number, required: true },
    platformFee: { type: Number, required: true },
    gstRate: { type: Number, default: 18 },
    gstAmount: { type: Number, required: true },
    total: { type: Number, required: true },
    professionalGSTIN: String,
    professionalName: String,
    professionalAddress: String,
    clientName: String,
    clientAddress: String,
    lines: { type: [InvoiceLineSchema], default: [] },
    pdfUrl: String,
    emailedAt: Date,
  },
  { timestamps: true }
);

export const Service = models.Service || model("Service", ServiceSchema);
export const Availability =
  models.Availability || model("Availability", AvailabilitySchema);
export const Booking = models.Booking || model("Booking", BookingSchema);
export const Proposal = models.Proposal || model("Proposal", ProposalSchema);
export const Review = models.Review || model("Review", ReviewSchema);
export const Dispute = models.Dispute || model("Dispute", DisputeSchema);
export const Invoice = models.Invoice || model("Invoice", InvoiceSchema);
