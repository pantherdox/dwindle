import mongoose, { Schema, models, model } from "mongoose";

const InterestSchema = new Schema(
  {
    investor: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    status: {
      type: String,
      enum: ["watching", "interested", "in-discussion", "soft-committed", "committed", "passed"],
      default: "interested",
      index: true,
    },
    amount: Number,
    note: String,
  },
  { timestamps: true }
);
InterestSchema.index({ investor: 1, startup: 1 }, { unique: true });

export const Interest = models.Interest || model("Interest", InterestSchema);
