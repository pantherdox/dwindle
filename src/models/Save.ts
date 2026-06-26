import mongoose, { Schema, models, model } from "mongoose";

const SaveSchema = new Schema(
  {
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
  },
  { timestamps: true }
);
SaveSchema.index({ user: 1, startup: 1 }, { unique: true });

export const Save = models.Save || model("Save", SaveSchema);
