import { Schema, models, model } from "mongoose";

const NotificationSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    type: { type: String, required: true },
    payload: { type: Schema.Types.Mixed, default: {} },
    readAt: Date,
  },
  { timestamps: true }
);

NotificationSchema.index({ user: 1, createdAt: -1 });

const NotificationPrefSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true, index: true },
    inApp: {
      message: { type: Boolean, default: true },
      connectionRequest: { type: Boolean, default: true },
      interest: { type: Boolean, default: true },
      milestoneVerified: { type: Boolean, default: true },
      ndaRequest: { type: Boolean, default: true },
      booking: { type: Boolean, default: true },
      proposal: { type: Boolean, default: true },
    },
    email: {
      message: { type: Boolean, default: true },
      connectionRequest: { type: Boolean, default: true },
      interest: { type: Boolean, default: true },
      milestoneVerified: { type: Boolean, default: true },
      ndaRequest: { type: Boolean, default: true },
      booking: { type: Boolean, default: true },
      proposal: { type: Boolean, default: true },
    },
    digest: { type: String, enum: ["instant", "daily", "weekly", "off"], default: "instant" },
    push: {
      message: { type: Boolean, default: true },
      interest: { type: Boolean, default: true },
      booking: { type: Boolean, default: true },
      proposal: { type: Boolean, default: true },
    },
  },
  { timestamps: true }
);

const PushSubscriptionSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    endpoint: { type: String, required: true, unique: true },
    keys: {
      p256dh: String,
      auth: String,
    },
    userAgent: String,
  },
  { timestamps: true }
);

export const Notification = models.Notification || model("Notification", NotificationSchema);
export const NotificationPref =
  models.NotificationPref || model("NotificationPref", NotificationPrefSchema);
export const PushSubscription =
  models.PushSubscription || model("PushSubscription", PushSubscriptionSchema);
