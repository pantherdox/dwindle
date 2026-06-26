import { Schema, models, model } from "mongoose";

// Phase 5 — Due Diligence Room.
//
// Storage model: every uploaded blob lives in object storage (R2/S3) under a
// per-startup prefix. The DB stores metadata + an object key, never the file
// itself. Downloads stream the object through the server so we can stamp a
// per-viewer watermark before handing the bytes to the client.

const DDFolderSchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    name: { type: String, required: true },
    order: { type: Number, default: 0 },
    // Lock high-sensitivity folders (e.g. "Pitch Materials") so the viewer
    // refuses right-click + print and the server only serves them through
    // the watermarking pipeline. Defense in depth, not real DRM.
    locked: { type: Boolean, default: false },
  },
  { timestamps: true }
);
DDFolderSchema.index({ startup: 1, name: 1 }, { unique: true });

const DDDocumentSchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    folder: { type: String, default: "Financial Docs", index: true },
    name: { type: String, required: true },
    // Object storage key (e.g. dd/<startupId>/<uuid>-<safeName>). Authoritative
    // location; do NOT serve `fileUrl` directly to investors — always proxy
    // through the watermarking download route.
    key: { type: String },
    fileUrl: String,
    fileType: String,
    sizeBytes: Number,
    sha256: String,
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User" },
    // 'uploading' = presigned URL issued but client hasn't confirmed.
    // 'active'    = confirmed, visible.
    // 'deleted'   = soft-deleted; object also removed from storage.
    status: {
      type: String,
      enum: ["uploading", "active", "deleted"],
      default: "uploading",
      index: true,
    },
    deletedAt: Date,
  },
  { timestamps: true }
);
DDDocumentSchema.index({ startup: 1, folder: 1, status: 1 });

const DDAccessSchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    status: {
      type: String,
      enum: ["pending-nda", "active", "revoked"],
      default: "pending-nda",
      index: true,
    },
    grantedAt: Date,
    revokedAt: Date,
    expiresAt: { type: Date, index: true },
    lastViewedAt: Date,
    // Granular scope. Empty `folders` AND empty `documents` means "all folders".
    // If either is populated the union is granted.
    folders: { type: [String], default: [] },
    documents: [{ type: Schema.Types.ObjectId, ref: "DDDocument" }],
    // Firm-level access: when set, any user with `User.firmId === firmId` is
    // treated as having this access record. Used to onboard whole VC firms
    // without re-signing NDAs per partner.
    firmId: { type: String, index: true },
    nda: { type: Schema.Types.ObjectId, ref: "NDA" },
  },
  { timestamps: true }
);
DDAccessSchema.index({ startup: 1, user: 1 }, { unique: true, sparse: true });
DDAccessSchema.index({ startup: 1, firmId: 1 });

const NDATemplateSchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    version: { type: Number, default: 1 },
    // Either a hosted PDF URL or inline markdown body. Markdown is rendered
    // server-side at signing time and burned into a PDF with the signer's
    // name + timestamp.
    fileUrl: String,
    markdown: String,
    uploadedBy: { type: Schema.Types.ObjectId, ref: "User" },
    active: { type: Boolean, default: true },
  },
  { timestamps: true }
);
NDATemplateSchema.index({ startup: 1, version: -1 });

const NDASchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    template: { type: Schema.Types.ObjectId, ref: "NDATemplate" },
    version: { type: Number, default: 1 },
    fullName: { type: String, required: true },
    signedAt: { type: Date, default: Date.now },
    ipAddress: String,
    userAgent: String,
    // Storage key for the burned-in PDF (signature page with parties +
    // timestamp). Investors can re-download from their DD Room sidebar.
    signedPdfKey: String,
    signedPdfUrl: String,
  },
  { timestamps: true }
);
NDASchema.index({ startup: 1, user: 1, version: -1 });

const DDViewLogSchema = new Schema(
  {
    startup: { type: Schema.Types.ObjectId, ref: "Startup", required: true, index: true },
    document: { type: Schema.Types.ObjectId, ref: "DDDocument", required: true, index: true },
    user: { type: Schema.Types.ObjectId, ref: "User", required: true, index: true },
    // 'view'        — investor opened the doc through the watermarking route.
    // 'download'    — investor exported a copy.
    // 'scrub-flag'  — viewer detected bulk-screenshot scroll pattern (Phase 5.8).
    kind: { type: String, enum: ["view", "download", "scrub-flag"], required: true },
    ipAddress: String,
    userAgent: String,
    // Cheap engagement signal — for PDFs we record how many pages were
    // requested. Lets us power the heat-map without a separate analytics
    // pipeline.
    pages: Number,
    durationMs: Number,
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);
DDViewLogSchema.index({ startup: 1, createdAt: -1 });
DDViewLogSchema.index({ user: 1, createdAt: -1 });

export const DDFolder = models.DDFolder || model("DDFolder", DDFolderSchema);
export const DDDocument = models.DDDocument || model("DDDocument", DDDocumentSchema);
export const DDAccess = models.DDAccess || model("DDAccess", DDAccessSchema);
export const NDATemplate = models.NDATemplate || model("NDATemplate", NDATemplateSchema);
export const NDA = models.NDA || model("NDA", NDASchema);
export const DDViewLog = models.DDViewLog || model("DDViewLog", DDViewLogSchema);
