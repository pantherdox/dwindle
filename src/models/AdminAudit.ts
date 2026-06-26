import { Schema, models, model } from "mongoose";

// Append-only log of every action taken by an admin user. Read in the admin UI
// to provide accountability for verification approvals, rejections, shadow bans,
// and report resolutions.
const AdminAuditSchema = new Schema(
  {
    admin: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    action: { type: String, required: true, index: true },
    target: {
      type: { type: String, required: true },
      id: { type: Schema.Types.ObjectId, required: true },
    },
    meta: { type: Schema.Types.Mixed, default: {} },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

AdminAuditSchema.index({ createdAt: -1 });

export const AdminAudit = models.AdminAudit || model("AdminAudit", AdminAuditSchema);
