"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { Startup } from "@/models/Startup";
import { User } from "@/models/User";
import {
  DDAccess,
  DDDocument,
  DDFolder,
  DDViewLog,
  NDA,
  NDATemplate,
} from "@/models/DDRoom";
import { requireAuth, timeAgo, toId } from "./_util";
import {
  buildKey,
  deleteObject,
  getUploadUrl as r2Upload,
  putObject,
  storageProvider,
} from "@/lib/storage/r2";
import { validateUpload, DD_MAX_BYTES, inferKindFromName } from "@/lib/storage/dd-validate";
import { resolveAccess } from "@/lib/dd-room/access";
import { renderSignedNda } from "@/lib/storage/watermark";
import { dispatchNotification } from "./notifications";

// ────────────────────────────────────────────────────────────────────────────
//  Helpers
// ────────────────────────────────────────────────────────────────────────────

async function getCallerStartup(userId: string) {
  const s = await Startup.findOne({ $or: [{ owner: userId }, { founders: userId }] })
    .sort({ createdAt: 1 })
    .lean<{ _id: unknown; name?: string; owner?: unknown }>();
  return s;
}

async function requireFounderStartup(userId: string) {
  const s = await getCallerStartup(userId);
  if (!s) throw new Error("NO_STARTUP");
  return s;
}

async function clientHeaders() {
  const h = await headers();
  const ip =
    h.get("x-forwarded-for")?.split(",")[0].trim() ??
    h.get("x-real-ip") ??
    h.get("cf-connecting-ip") ??
    "";
  const ua = h.get("user-agent") ?? "";
  return { ip, ua };
}

function folderSlug(name: string) {
  return name
    .trim()
    .replace(/\s+/g, " ")
    .slice(0, 80);
}

// Default folder set we seed for a startup the first time it touches DD Room.
const DEFAULT_FOLDERS = [
  { name: "Financial Docs", order: 0 },
  { name: "Legal", order: 1 },
  { name: "Cap Table", order: 2 },
  { name: "Pitch Materials", order: 3, locked: true },
  { name: "Compliance", order: 4 },
];

async function ensureDefaultFolders(startupId: string) {
  const count = await DDFolder.countDocuments({ startup: startupId });
  if (count > 0) return;
  await DDFolder.insertMany(
    DEFAULT_FOLDERS.map((f) => ({ ...f, startup: startupId })),
    { ordered: false }
  ).catch(() => {});
}

// ────────────────────────────────────────────────────────────────────────────
//  Founder dashboard
// ────────────────────────────────────────────────────────────────────────────

export type DDFolderDTO = {
  id: string;
  name: string;
  order: number;
  locked: boolean;
  count: number;
};

export type DDDocumentDTO = {
  id: string;
  name: string;
  folder: string;
  kind: "pdf" | "xlsx" | "doc" | "image" | "other";
  sizeBytes: number;
  uploadedAt: string;
  uploadedBy: string;
  viewCount: number;
  uniqueViewers: number;
  lastViewedAt: string | null;
};

export type DDAccessDTO = {
  id: string;
  userId: string;
  name: string;
  email: string;
  avatarUrl?: string;
  firm?: string;
  isFirm: boolean;
  status: "pending-nda" | "active" | "revoked";
  expiresAt: string | null;
  lastViewedAt: string | null;
  grantedAt: string | null;
  folders: string[];
  documents: string[];
  ndaSignedAt: string | null;
  subtitle: string;
};

export async function getFounderDDRoom(): Promise<{
  startup: { id: string; name: string } | null;
  folders: DDFolderDTO[];
  documents: DDDocumentDTO[];
  pending: DDAccessDTO[];
  active: DDAccessDTO[];
  revoked: DDAccessDTO[];
  ndaTemplate: { id: string; version: number; markdown: string | null; fileUrl: string | null } | null;
  storageProvider: ReturnType<typeof storageProvider>;
}> {
  const ctx = await requireAuth();
  const s = await getCallerStartup(ctx.userId);
  if (!s) {
    return {
      startup: null,
      folders: [],
      documents: [],
      pending: [],
      active: [],
      revoked: [],
      ndaTemplate: null,
      storageProvider: storageProvider(),
    };
  }
  const startupId = toId(s._id);
  await ensureDefaultFolders(startupId);

  const [folders, docs, accesses, template] = await Promise.all([
    DDFolder.find({ startup: startupId })
      .sort({ order: 1, name: 1 })
      .lean<{ _id: unknown; name?: string; order?: number; locked?: boolean }[]>(),
    DDDocument.find({ startup: startupId, status: "active" })
      .sort({ createdAt: -1 })
      .lean<{
        _id: unknown;
        name?: string;
        folder?: string;
        fileType?: string;
        sizeBytes?: number;
        createdAt?: Date;
        uploadedBy?: unknown;
      }[]>(),
    DDAccess.find({ startup: startupId })
      .sort({ updatedAt: -1 })
      .populate({ path: "user", select: "name email avatarUrl investor" })
      .populate({ path: "nda", select: "signedAt" })
      .lean<AccessLeanPopulated[]>(),
    NDATemplate.findOne({ startup: startupId, active: true })
      .sort({ version: -1 })
      .lean<{ _id: unknown; version?: number; markdown?: string; fileUrl?: string }>(),
  ]);

  // Per-doc view stats in one aggregation.
  const stats = await DDViewLog.aggregate<{
    _id: unknown;
    views: number;
    uniqueUsers: string[];
    last: Date;
  }>([
    { $match: { startup: new mongoose.Types.ObjectId(startupId) } },
    {
      $group: {
        _id: "$document",
        views: { $sum: 1 },
        uniqueUsers: { $addToSet: "$user" },
        last: { $max: "$createdAt" },
      },
    },
  ]);
  const statsByDoc = new Map(stats.map((s) => [toId(s._id), s]));

  const folderCounts = new Map<string, number>();
  for (const d of docs) {
    const f = d.folder ?? "Financial Docs";
    folderCounts.set(f, (folderCounts.get(f) ?? 0) + 1);
  }

  const founder = await User.findById(ctx.userId).select("name email").lean<{ name?: string; email?: string }>();

  const ddtocFolder: DDFolderDTO[] = folders.map((f) => ({
    id: toId(f._id),
    name: f.name ?? "Folder",
    order: f.order ?? 0,
    locked: !!f.locked,
    count: folderCounts.get(f.name ?? "") ?? 0,
  }));

  const ddDocs: DDDocumentDTO[] = docs.map((d) => {
    const st = statsByDoc.get(toId(d._id));
    return {
      id: toId(d._id),
      name: d.name ?? "Untitled",
      folder: d.folder ?? "Financial Docs",
      kind: inferKindFromName(d.name ?? ""),
      sizeBytes: d.sizeBytes ?? 0,
      uploadedAt: d.createdAt ? d.createdAt.toISOString() : new Date().toISOString(),
      uploadedBy: toId(d.uploadedBy) === ctx.userId ? "You" : founder?.name ?? "Founder",
      viewCount: st?.views ?? 0,
      uniqueViewers: st?.uniqueUsers?.length ?? 0,
      lastViewedAt: st?.last ? st.last.toISOString() : null,
    };
  });

  const toDto = (a: AccessLeanPopulated): DDAccessDTO => ({
    id: toId(a._id),
    userId: toId(a.user?._id),
    name: a.user?.name ?? "Investor",
    email: a.user?.email ?? "",
    avatarUrl: a.user?.avatarUrl,
    firm: a.user?.investor?.firm,
    isFirm: !!a.firmId,
    status: a.status ?? "pending-nda",
    expiresAt: a.expiresAt ? a.expiresAt.toISOString() : null,
    lastViewedAt: a.lastViewedAt ? a.lastViewedAt.toISOString() : null,
    grantedAt: a.grantedAt ? a.grantedAt.toISOString() : null,
    folders: a.folders ?? [],
    documents: (a.documents ?? []).map(toId),
    ndaSignedAt: a.nda?.signedAt ? a.nda.signedAt.toISOString() : null,
    subtitle: subtitleFor(a),
  });

  const pending: DDAccessDTO[] = accesses.filter((a) => a.status === "pending-nda").map(toDto);
  const active: DDAccessDTO[] = accesses.filter((a) => a.status === "active").map(toDto);
  const revoked: DDAccessDTO[] = accesses.filter((a) => a.status === "revoked").map(toDto);

  return {
    startup: { id: startupId, name: s.name ?? "Your startup" },
    folders: ddtocFolder,
    documents: ddDocs,
    pending,
    active,
    revoked,
    ndaTemplate: template
      ? {
          id: toId(template._id),
          version: template.version ?? 1,
          markdown: template.markdown ?? null,
          fileUrl: template.fileUrl ?? null,
        }
      : null,
    storageProvider: storageProvider(),
  };
}

type AccessLeanPopulated = {
  _id: unknown;
  status?: "pending-nda" | "active" | "revoked";
  expiresAt?: Date;
  grantedAt?: Date;
  lastViewedAt?: Date;
  folders?: string[];
  documents?: unknown[];
  firmId?: string;
  user?: {
    _id?: unknown;
    name?: string;
    email?: string;
    avatarUrl?: string;
    investor?: { firm?: string };
  };
  nda?: { signedAt?: Date };
};

function subtitleFor(a: AccessLeanPopulated): string {
  if (a.status === "revoked")
    return `Revoked ${a.lastViewedAt ? timeAgo(a.lastViewedAt) : "—"}`;
  if (a.status === "pending-nda") return "Awaiting NDA signature";
  if (a.lastViewedAt) return `Last viewed ${timeAgo(a.lastViewedAt)}`;
  if (a.grantedAt) return `Granted ${timeAgo(a.grantedAt)}`;
  return "Active";
}

// ────────────────────────────────────────────────────────────────────────────
//  Folder mgmt
// ────────────────────────────────────────────────────────────────────────────

const CreateFolder = z.object({
  name: z.string().min(1).max(80),
  locked: z.boolean().optional(),
});

export async function createDDFolder(input: z.infer<typeof CreateFolder>) {
  const ctx = await requireAuth();
  // Phase 7.3 — DD Room is gated on Founder Pro (or Investor Pro for the
  // investor side, but folder creation is founder-side only). The gate
  // throws PAYWALL_dd-room which the UI catches and renders <PaywallCTA>.
  const { requirePlan } = await import("@/lib/payments/gating");
  await requirePlan("dd-room", ctx.userId);
  const s = await requireFounderStartup(ctx.userId);
  const { name, locked } = CreateFolder.parse(input);
  const order = await DDFolder.countDocuments({ startup: s._id });
  await DDFolder.create({
    startup: s._id,
    name: folderSlug(name),
    order,
    locked: !!locked,
  });
  revalidatePath("/dd-room");
  return { ok: true };
}

const DeleteFolder = z.object({ folderId: z.string().min(1) });

export async function deleteDDFolder(input: z.infer<typeof DeleteFolder>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const { folderId } = DeleteFolder.parse(input);
  if (!mongoose.Types.ObjectId.isValid(folderId)) throw new Error("INVALID_ID");
  const f = await DDFolder.findOne({ _id: folderId, startup: s._id });
  if (!f) throw new Error("NOT_FOUND");
  const count = await DDDocument.countDocuments({
    startup: s._id,
    folder: f.name,
    status: "active",
  });
  if (count > 0) throw new Error("FOLDER_NOT_EMPTY");
  await f.deleteOne();
  revalidatePath("/dd-room");
  return { ok: true };
}

// ────────────────────────────────────────────────────────────────────────────
//  Upload pipeline
// ────────────────────────────────────────────────────────────────────────────

const UploadUrl = z.object({
  folder: z.string().min(1).max(80),
  filename: z.string().min(1).max(240),
  contentType: z.string().min(1).max(120),
  sizeBytes: z.number().int().positive().max(DD_MAX_BYTES),
});

export async function getDDUploadUrl(input: z.infer<typeof UploadUrl>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const data = UploadUrl.parse(input);
  const v = validateUpload({
    filename: data.filename,
    contentType: data.contentType,
    sizeBytes: data.sizeBytes,
  });
  if (!v.ok) throw new Error(v.reason);

  const folderExists = await DDFolder.exists({ startup: s._id, name: data.folder });
  if (!folderExists) throw new Error("UNKNOWN_FOLDER");

  const key = buildKey(`dd/${toId(s._id)}`, data.filename);
  const presigned = await r2Upload({
    key,
    contentType: data.contentType,
    contentLength: data.sizeBytes,
  });

  const doc = await DDDocument.create({
    startup: s._id,
    folder: data.folder,
    name: data.filename,
    key,
    fileType: data.contentType,
    sizeBytes: data.sizeBytes,
    uploadedBy: ctx.userId,
    status: "uploading",
  });

  return {
    documentId: toId(doc._id),
    upload: presigned,
  };
}

const ConfirmUpload = z.object({
  documentId: z.string().min(1),
  sha256: z.string().min(40).max(128).optional(),
});

export async function confirmDDUpload(input: z.infer<typeof ConfirmUpload>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const { documentId, sha256 } = ConfirmUpload.parse(input);
  if (!mongoose.Types.ObjectId.isValid(documentId)) throw new Error("INVALID_ID");
  const doc = await DDDocument.findOne({ _id: documentId, startup: s._id });
  if (!doc) throw new Error("NOT_FOUND");
  if (doc.status === "deleted") throw new Error("DELETED");
  doc.status = "active";
  if (sha256) doc.sha256 = sha256;
  await doc.save();
  revalidatePath("/dd-room");
  return { ok: true };
}

const DeleteDoc = z.object({ documentId: z.string().min(1) });

export async function deleteDDDocument(input: z.infer<typeof DeleteDoc>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const { documentId } = DeleteDoc.parse(input);
  const doc = await DDDocument.findOne({ _id: documentId, startup: s._id });
  if (!doc) throw new Error("NOT_FOUND");
  if (doc.key) {
    try {
      await deleteObject(doc.key);
    } catch (err) {
      // Bucket lifecycle will eventually GC orphaned objects, but we should
      // still log this so an operator can investigate.
      console.error("[dd-room] deleteObject failed", err);
    }
  }
  doc.status = "deleted";
  doc.deletedAt = new Date();
  await doc.save();
  revalidatePath("/dd-room");
  return { ok: true };
}

// ────────────────────────────────────────────────────────────────────────────
//  NDA template (founder)
// ────────────────────────────────────────────────────────────────────────────

const SaveNdaTemplate = z.object({
  markdown: z.string().max(20000).optional(),
  fileUrl: z.string().url().optional(),
});

export async function saveDDNdaTemplate(input: z.infer<typeof SaveNdaTemplate>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const { markdown, fileUrl } = SaveNdaTemplate.parse(input);
  if (!markdown && !fileUrl) throw new Error("NDA_EMPTY");
  const latest = await NDATemplate.findOne({ startup: s._id })
    .sort({ version: -1 })
    .lean<{ version?: number }>();
  const version = (latest?.version ?? 0) + 1;
  await NDATemplate.updateMany({ startup: s._id }, { $set: { active: false } });
  await NDATemplate.create({
    startup: s._id,
    version,
    markdown: markdown ?? null,
    fileUrl: fileUrl ?? null,
    uploadedBy: ctx.userId,
    active: true,
  });
  revalidatePath("/dd-room");
  return { ok: true, version };
}

// ────────────────────────────────────────────────────────────────────────────
//  Access control — founder side
// ────────────────────────────────────────────────────────────────────────────

const InviteAccess = z.object({
  email: z.string().email(),
  expiresAt: z.string().datetime().nullable().optional(),
  folders: z.array(z.string()).optional(),
  documents: z.array(z.string()).optional(),
});

export async function inviteDDAccess(input: z.infer<typeof InviteAccess>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const data = InviteAccess.parse(input);
  const invitee = await User.findOne({ email: data.email.toLowerCase() })
    .select("name email firmId investor")
    .lean<{ _id: unknown; name?: string; email?: string; firmId?: string; investor?: { firm?: string } }>();
  if (!invitee) throw new Error("USER_NOT_FOUND");

  const docIds = (data.documents ?? []).filter((d) => mongoose.Types.ObjectId.isValid(d));
  const expiresAt = data.expiresAt ? new Date(data.expiresAt) : undefined;

  const existing = await DDAccess.findOne({ startup: s._id, user: invitee._id });
  if (existing) {
    existing.folders = data.folders ?? existing.folders;
    existing.documents = docIds.length ? docIds : existing.documents;
    if (data.expiresAt !== undefined) existing.expiresAt = expiresAt;
    if (existing.status === "revoked") existing.status = "pending-nda";
    await existing.save();
  } else {
    await DDAccess.create({
      startup: s._id,
      user: invitee._id,
      status: "pending-nda",
      folders: data.folders ?? [],
      documents: docIds,
      expiresAt,
      firmId: invitee.firmId,
    });
  }

  await dispatchNotification({
    userId: toId(invitee._id),
    type: "ndaRequest",
    payload: {
      title: `${s.name ?? "A founder"} invited you to a DD Room`,
      body: "Sign the NDA to access financials, cap table, and pitch materials.",
      url: `/dd-room/${toId(s._id)}`,
      actorId: ctx.userId,
      meta: { startupId: toId(s._id) },
    },
  });

  revalidatePath("/dd-room");
  return { ok: true };
}

const UpdateScope = z.object({
  accessId: z.string().min(1),
  folders: z.array(z.string()).optional(),
  documents: z.array(z.string()).optional(),
  expiresAt: z.string().datetime().nullable().optional(),
});

export async function updateDDAccessScope(input: z.infer<typeof UpdateScope>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const data = UpdateScope.parse(input);
  const a = await DDAccess.findOne({ _id: data.accessId, startup: s._id });
  if (!a) throw new Error("NOT_FOUND");
  if (data.folders) a.folders = data.folders;
  if (data.documents) {
    a.documents = data.documents.filter((d) => mongoose.Types.ObjectId.isValid(d));
  }
  if (data.expiresAt !== undefined) {
    a.expiresAt = data.expiresAt ? new Date(data.expiresAt) : undefined;
  }
  await a.save();
  revalidatePath("/dd-room");
  return { ok: true };
}

const ToggleAccess = z.object({
  accessId: z.string().min(1),
  enabled: z.boolean(),
});

export async function toggleDDAccess(input: z.infer<typeof ToggleAccess>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const { accessId, enabled } = ToggleAccess.parse(input);
  const a = await DDAccess.findOne({ _id: accessId, startup: s._id });
  if (!a) throw new Error("NOT_FOUND");
  if (enabled) {
    if (!a.nda) {
      // Re-enabling without an NDA on file shouldn't grant; bounce back to
      // pending so the investor has to re-sign.
      a.status = "pending-nda";
    } else {
      a.status = "active";
      a.grantedAt = a.grantedAt ?? new Date();
      a.revokedAt = undefined;
    }
  } else {
    a.status = "revoked";
    a.revokedAt = new Date();
  }
  await a.save();
  revalidatePath("/dd-room");
  return { ok: true, status: a.status };
}

const RevokeAllForUser = z.object({ userId: z.string().min(1) });

export async function revokeAllAccessForUser(input: z.infer<typeof RevokeAllForUser>) {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const { userId } = RevokeAllForUser.parse(input);
  await DDAccess.updateMany(
    { startup: s._id, user: userId, status: { $ne: "revoked" } },
    { $set: { status: "revoked", revokedAt: new Date() } }
  );
  revalidatePath("/dd-room");
  return { ok: true };
}

// ────────────────────────────────────────────────────────────────────────────
//  Investor — request access, sign NDA, view docs
// ────────────────────────────────────────────────────────────────────────────

const RequestAccess = z.object({ startupId: z.string().min(1) });

export async function requestDDAccess(input: z.infer<typeof RequestAccess>) {
  const ctx = await requireAuth();
  const { startupId } = RequestAccess.parse(input);
  if (!mongoose.Types.ObjectId.isValid(startupId)) throw new Error("INVALID_ID");
  const s = await Startup.findById(startupId).select("name owner").lean<{
    _id: unknown;
    name?: string;
    owner?: unknown;
  }>();
  if (!s) throw new Error("NOT_FOUND");
  if (toId(s.owner) === ctx.userId) throw new Error("OWN_STARTUP");

  const me = await User.findById(ctx.userId)
    .select("name firmId verified")
    .lean<{ name?: string; firmId?: string; verified?: boolean }>();
  // Acceptance: investor must be verified before requesting access (Phase 4).
  if (!me?.verified) throw new Error("VERIFICATION_REQUIRED");

  const existing = await DDAccess.findOne({ startup: startupId, user: ctx.userId });
  if (!existing) {
    await DDAccess.create({
      startup: startupId,
      user: ctx.userId,
      status: "pending-nda",
      firmId: me?.firmId,
    });
  }

  // Ping the founder.
  await dispatchNotification({
    userId: toId(s.owner),
    type: "ndaRequest",
    payload: {
      title: `${me?.name ?? "An investor"} requested DD Room access`,
      body: "Send the NDA from your DD Room dashboard.",
      url: "/dd-room",
      actorId: ctx.userId,
      meta: { startupId },
    },
  });

  return { ok: true };
}

const SignNda = z.object({
  startupId: z.string().min(1),
  fullName: z.string().min(2).max(120),
});

export async function signDDNda(input: z.infer<typeof SignNda>) {
  const ctx = await requireAuth();
  const { startupId, fullName } = SignNda.parse(input);
  if (!mongoose.Types.ObjectId.isValid(startupId)) throw new Error("INVALID_ID");

  const s = await Startup.findById(startupId)
    .select("name owner")
    .lean<{ _id: unknown; name?: string; owner?: unknown }>();
  if (!s) throw new Error("NOT_FOUND");

  const access = await DDAccess.findOne({ startup: startupId, user: ctx.userId });
  if (!access || access.status === "revoked") throw new Error("NO_ACCESS_RECORD");

  const tmpl = await NDATemplate.findOne({ startup: startupId, active: true })
    .sort({ version: -1 })
    .lean<{ _id: unknown; version?: number; markdown?: string; fileUrl?: string }>();

  const founder = await User.findById(toId(s.owner))
    .select("name email")
    .lean<{ name?: string; email?: string }>();
  const me = await User.findById(ctx.userId)
    .select("name email")
    .lean<{ name?: string; email?: string }>();
  const { ip, ua } = await clientHeaders();

  const pdfBytes = await renderSignedNda({
    startupName: s.name ?? "Startup",
    founderName: founder?.name ?? "Founder",
    founderEmail: founder?.email ?? "",
    investorName: fullName,
    investorEmail: me?.email ?? "",
    signedAt: new Date(),
    ipAddress: ip,
    body: tmpl?.markdown ?? "",
  });

  const key = buildKey(`dd/${toId(s._id)}/nda`, `nda-${ctx.userId}.pdf`);
  await putObject({ key, body: Buffer.from(pdfBytes), contentType: "application/pdf" });

  const nda = await NDA.create({
    startup: startupId,
    user: ctx.userId,
    template: tmpl?._id,
    version: tmpl?.version ?? 1,
    fullName,
    signedAt: new Date(),
    ipAddress: ip,
    userAgent: ua,
    signedPdfKey: key,
  });

  access.status = "active";
  access.nda = nda._id as mongoose.Types.ObjectId;
  access.grantedAt = new Date();
  await access.save();

  // Notify founder.
  await dispatchNotification({
    userId: toId(s.owner),
    type: "ndaRequest",
    payload: {
      title: `${fullName} signed the NDA for ${s.name ?? "your startup"}`,
      body: "They now have read-only access to the DD Room.",
      url: "/dd-room",
      actorId: ctx.userId,
      meta: { startupId },
    },
  });

  revalidatePath(`/dd-room/${startupId}`);
  return { ok: true };
}

// What the investor sees: file list + folder list, scoped by access record.
export type InvestorDDView =
  | { state: "no-access" }
  | { state: "expired" }
  | { state: "pending-nda"; nda: { markdown: string | null; fileUrl: string | null; version: number } }
  | {
      state: "active";
      startup: { id: string; name: string };
      folders: { name: string; locked: boolean; count: number }[];
      documents: DDDocumentDTO[];
      ndaUrl: string | null;
    };

export async function getInvestorDDRoom(startupId: string): Promise<InvestorDDView> {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(startupId)) return { state: "no-access" };
  const decision = await resolveAccess({ startupId, userId: ctx.userId });

  if (decision.kind === "none") return { state: "no-access" };
  if (decision.kind === "expired") return { state: "expired" };
  if (decision.kind === "pending-nda") {
    const tmpl = await NDATemplate.findOne({ startup: startupId, active: true })
      .sort({ version: -1 })
      .lean<{ markdown?: string; fileUrl?: string; version?: number }>();
    return {
      state: "pending-nda",
      nda: {
        markdown: tmpl?.markdown ?? null,
        fileUrl: tmpl?.fileUrl ?? null,
        version: tmpl?.version ?? 1,
      },
    };
  }

  // owner OR investor
  const startup = await Startup.findById(startupId)
    .select("name")
    .lean<{ _id: unknown; name?: string }>();
  if (!startup) return { state: "no-access" };

  const folders = await DDFolder.find({ startup: startupId })
    .sort({ order: 1, name: 1 })
    .lean<{ _id: unknown; name?: string; locked?: boolean }[]>();
  const docs = await DDDocument.find({ startup: startupId, status: "active" })
    .sort({ createdAt: -1 })
    .lean<{
      _id: unknown;
      name?: string;
      folder?: string;
      sizeBytes?: number;
      createdAt?: Date;
      fileType?: string;
    }[]>();

  const filteredDocs = docs.filter((d) => {
    if (decision.kind === "owner") return true;
    if (decision.scopeAllFolders) return true;
    if (d.folder && decision.folders.includes(d.folder)) return true;
    if (decision.documents.includes(toId(d._id))) return true;
    return false;
  });

  const folderCounts = new Map<string, number>();
  for (const d of filteredDocs) {
    const f = d.folder ?? "Financial Docs";
    folderCounts.set(f, (folderCounts.get(f) ?? 0) + 1);
  }

  const visibleFolders = folders
    .filter((f) => {
      if (decision.kind === "owner") return true;
      if (decision.scopeAllFolders) return true;
      return decision.folders.includes(f.name ?? "");
    })
    .map((f) => ({
      name: f.name ?? "Folder",
      locked: !!f.locked,
      count: folderCounts.get(f.name ?? "") ?? 0,
    }));

  // Mark "last viewed" — best-effort signal for the founder list.
  if (decision.kind === "investor") {
    await DDAccess.updateOne(
      { _id: decision.accessId },
      { $set: { lastViewedAt: new Date() } }
    ).catch(() => {});
  }

  // Find this investor's signed NDA for re-download.
  let ndaUrl: string | null = null;
  if (decision.kind === "investor") {
    const nda = await NDA.findOne({ startup: startupId, user: ctx.userId })
      .sort({ signedAt: -1 })
      .lean<{ _id: unknown }>();
    if (nda) ndaUrl = `/api/dd-room/nda/${toId(nda._id)}`;
  }

  return {
    state: "active",
    startup: { id: toId(startup._id), name: startup.name ?? "Startup" },
    folders: visibleFolders,
    documents: filteredDocs.map((d) => ({
      id: toId(d._id),
      name: d.name ?? "Untitled",
      folder: d.folder ?? "Financial Docs",
      kind: inferKindFromName(d.name ?? ""),
      sizeBytes: d.sizeBytes ?? 0,
      uploadedAt: d.createdAt ? d.createdAt.toISOString() : new Date().toISOString(),
      uploadedBy: "Founder",
      viewCount: 0,
      uniqueViewers: 0,
      lastViewedAt: null,
    })),
    ndaUrl,
  };
}

// Index: list every startup the investor has any DDAccess to.
export async function listInvestorDDRooms(): Promise<{
  rooms: { startupId: string; name: string; status: "pending-nda" | "active" | "revoked" }[];
}> {
  const ctx = await requireAuth();
  const accesses = await DDAccess.find({ user: ctx.userId })
    .sort({ updatedAt: -1 })
    .populate({ path: "startup", select: "name" })
    .lean<{ _id: unknown; status?: "pending-nda" | "active" | "revoked"; startup?: { _id?: unknown; name?: string } }[]>();
  return {
    rooms: accesses
      .filter((a) => a.startup)
      .map((a) => ({
        startupId: toId(a.startup?._id),
        name: a.startup?.name ?? "Startup",
        status: a.status ?? "pending-nda",
      })),
  };
}

// ────────────────────────────────────────────────────────────────────────────
//  Activity log (founder)
// ────────────────────────────────────────────────────────────────────────────

export type ActivityRow = {
  id: string;
  kind: "view" | "download" | "scrub-flag";
  documentName: string;
  documentId: string;
  user: string;
  email: string;
  when: string;
  ip: string;
  ua: string;
};

export async function getDDActivity(limit = 50): Promise<ActivityRow[]> {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const rows = await DDViewLog.find({ startup: s._id })
    .sort({ createdAt: -1 })
    .limit(Math.min(200, Math.max(1, limit)))
    .populate({ path: "user", select: "name email" })
    .populate({ path: "document", select: "name" })
    .lean<{
      _id: unknown;
      kind?: "view" | "download" | "scrub-flag";
      ipAddress?: string;
      userAgent?: string;
      createdAt?: Date;
      user?: { name?: string; email?: string };
      document?: { _id?: unknown; name?: string };
    }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    kind: r.kind ?? "view",
    documentName: r.document?.name ?? "(deleted)",
    documentId: r.document?._id ? toId(r.document._id) : "",
    user: r.user?.name ?? "Unknown",
    email: r.user?.email ?? "",
    when: r.createdAt ? timeAgo(r.createdAt) : "—",
    ip: r.ipAddress ?? "",
    ua: r.userAgent ?? "",
  }));
}

export type HeatmapRow = { documentId: string; name: string; views: number };
export async function getDDHeatmap(): Promise<HeatmapRow[]> {
  const ctx = await requireAuth();
  const s = await requireFounderStartup(ctx.userId);
  const rows = await DDViewLog.aggregate<{ _id: unknown; views: number; name?: string }>([
    {
      $match: {
        startup: new mongoose.Types.ObjectId(toId(s._id)),
        // Exclude bot-flag rows from attention signal — they aren't engagement.
        kind: { $in: ["view", "download"] },
      },
    },
    {
      $group: {
        _id: "$document",
        views: { $sum: 1 },
      },
    },
    { $sort: { views: -1 } },
    { $limit: 20 },
    {
      $lookup: {
        from: "dddocuments",
        localField: "_id",
        foreignField: "_id",
        as: "doc",
      },
    },
    { $addFields: { name: { $arrayElemAt: ["$doc.name", 0] } } },
    { $project: { _id: 1, views: 1, name: 1 } },
  ]);
  return rows.map((r) => ({
    documentId: toId(r._id),
    name: r.name ?? "(deleted)",
    views: r.views,
  }));
}

// ────────────────────────────────────────────────────────────────────────────
//  Anti-scrape signals (Phase 5.8)
// ────────────────────────────────────────────────────────────────────────────

const ScrubFlag = z.object({
  documentId: z.string().min(1),
  events: z.number().int().positive().max(10000),
  windowMs: z.number().int().positive().max(60_000),
});

// Called by the embedded viewer when it detects rapid scrolling (suspected
// bulk-screenshot bot). Writes a `scrub-flag` row to DDViewLog so the founder
// sees it in the activity panel, and pings them once per 6h per (user,doc) to
// avoid notification floods.
export async function flagDDScrub(input: z.infer<typeof ScrubFlag>) {
  const ctx = await requireAuth();
  const { documentId, events, windowMs } = ScrubFlag.parse(input);
  if (!mongoose.Types.ObjectId.isValid(documentId)) return { ok: false };
  const doc = await DDDocument.findById(documentId)
    .select("startup name")
    .lean<{ _id: unknown; startup?: unknown; name?: string }>();
  if (!doc) return { ok: false };

  const decision = await resolveAccess({
    startupId: toId(doc.startup),
    userId: ctx.userId,
  });
  if (decision.kind !== "investor") return { ok: false };

  const { ip, ua } = await clientHeaders();
  await DDViewLog.create({
    startup: toId(doc.startup),
    document: documentId,
    user: ctx.userId,
    kind: "scrub-flag",
    ipAddress: ip,
    userAgent: ua,
    pages: events,
    durationMs: windowMs,
  });

  // Notify founder, throttled to once per 6h per (user, doc).
  const sixHoursAgo = new Date(Date.now() - 6 * 60 * 60 * 1000);
  const recent = await DDViewLog.findOne({
    startup: toId(doc.startup),
    document: documentId,
    user: ctx.userId,
    kind: "scrub-flag",
    createdAt: { $gte: sixHoursAgo, $lt: new Date(Date.now() - 1000) },
  })
    .select("_id")
    .lean<{ _id: unknown }>();
  if (recent) return { ok: true, notified: false };

  const startup = await Startup.findById(toId(doc.startup))
    .select("name owner")
    .lean<{ name?: string; owner?: unknown }>();
  const me = await User.findById(ctx.userId)
    .select("name")
    .lean<{ name?: string }>();
  if (startup?.owner) {
    await dispatchNotification({
      userId: toId(startup.owner),
      type: "ndaRequest",
      payload: {
        title: `Suspicious viewing pattern on ${startup.name ?? "your DD Room"}`,
        body: `${me?.name ?? "An investor"} is scrolling "${doc.name ?? "a document"}" unusually fast (possible screenshot bot).`,
        url: "/dd-room",
        actorId: ctx.userId,
        meta: { documentId, events, windowMs },
      },
    });
  }
  return { ok: true, notified: true };
}
