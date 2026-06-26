import mongoose, { Schema, models, model } from "mongoose";

const StartupViewSchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    viewedAt: { type: Date, default: Date.now },
  },
  { timestamps: false }
);
StartupViewSchema.index({ startup: 1, user: 1, viewedAt: -1 });

export const StartupView = models.StartupView || model("StartupView", StartupViewSchema);
