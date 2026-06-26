import "server-only";
import mongoose from "mongoose";
import { DDAccess, DDDocument } from "@/models/DDRoom";
import { User } from "@/models/User";
import { Startup } from "@/models/Startup";
import { toId } from "@/server/actions/_util";

// Phase 5 access decisions live here so server actions, route handlers, and
// background jobs all answer the same question the same way.

export type AccessDecision =
  | { kind: "owner" }
  | { kind: "investor"; accessId: string; scopeAllFolders: boolean; folders: string[]; documents: string[] }
  | { kind: "none" }
  | { kind: "pending-nda"; accessId: string }
  | { kind: "expired" };

type AccessLean = {
  _id: unknown;
  status?: "pending-nda" | "active" | "revoked";
  expiresAt?: Date;
  folders?: string[];
  documents?: unknown[];
};

function activeFilter(now: Date) {
  return {
    status: "active",
    $or: [{ expiresAt: { $exists: false } }, { expiresAt: null }, { expiresAt: { $gt: now } }],
  };
}

// Resolve the strongest access record this user has against this startup —
// either their personal record or a firm-level grant matching their firmId.
export async function resolveAccess(opts: {
  startupId: string;
  userId: string;
}): Promise<AccessDecision> {
  if (!mongoose.Types.ObjectId.isValid(opts.startupId)) return { kind: "none" };
  const now = new Date();

  const startup = await Startup.findById(opts.startupId)
    .select("owner founders")
    .lean<{ _id: unknown; owner?: unknown; founders?: unknown[] }>();
  if (!startup) return { kind: "none" };

  const ownerId = toId(startup.owner);
  const founderIds = (startup.founders ?? []).map(toId);
  if (ownerId === opts.userId || founderIds.includes(opts.userId)) {
    return { kind: "owner" };
  }

  const me = await User.findById(opts.userId).select("firmId").lean<{ firmId?: string }>();
  const userFilter: Record<string, unknown>[] = [{ user: opts.userId }];
  if (me?.firmId) userFilter.push({ firmId: me.firmId });

  const personal = await DDAccess.findOne({
    startup: opts.startupId,
    $or: userFilter,
  })
    .sort({ status: 1, updatedAt: -1 })
    .lean<AccessLean>();
  if (!personal) return { kind: "none" };

  if (personal.status === "revoked") return { kind: "none" };
  if (personal.status === "pending-nda") {
    return { kind: "pending-nda", accessId: toId(personal._id) };
  }
  // active
  if (personal.expiresAt && personal.expiresAt.getTime() <= now.getTime()) {
    return { kind: "expired" };
  }
  const folders = personal.folders ?? [];
  const docs = (personal.documents ?? []).map(toId);
  return {
    kind: "investor",
    accessId: toId(personal._id),
    scopeAllFolders: folders.length === 0 && docs.length === 0,
    folders,
    documents: docs,
  };
}

// Is the given document visible under this access decision?
export function canSeeDocument(
  decision: AccessDecision,
  doc: { folder?: string | null; id: string }
): boolean {
  if (decision.kind === "owner") return true;
  if (decision.kind !== "investor") return false;
  if (decision.scopeAllFolders) return true;
  if (doc.folder && decision.folders.includes(doc.folder)) return true;
  if (decision.documents.includes(doc.id)) return true;
  return false;
}

// Helper for the document route handler. Returns the doc if (a) it exists,
// (b) it's not deleted, and (c) the caller is allowed. Returns null otherwise
// so the caller can 404 — never 403 — and avoid leaking existence.
export async function loadAccessibleDocument(opts: {
  documentId: string;
  userId: string;
}): Promise<{ doc: DDDocLean; decision: AccessDecision } | null> {
  if (!mongoose.Types.ObjectId.isValid(opts.documentId)) return null;
  const doc = await DDDocument.findOne({ _id: opts.documentId, status: "active" }).lean<DDDocLean>();
  if (!doc) return null;
  const decision = await resolveAccess({
    startupId: toId(doc.startup),
    userId: opts.userId,
  });
  if (!canSeeDocument(decision, { folder: doc.folder, id: toId(doc._id) })) return null;
  return { doc, decision };
}

export type DDDocLean = {
  _id: unknown;
  startup: unknown;
  folder?: string;
  name?: string;
  key?: string;
  fileUrl?: string;
  fileType?: string;
  sizeBytes?: number;
  uploadedBy?: unknown;
  createdAt?: Date;
};
