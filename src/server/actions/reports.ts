"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Report } from "@/models/Report";
import { User } from "@/models/User";
import { Post } from "@/models/Post";
import { Startup } from "@/models/Startup";
import { AdminAudit } from "@/models/AdminAudit";
import { requireAdmin, requireAuth, toId } from "./_util";
import { SHADOW_BAN_THRESHOLD } from "@/lib/verification/config";

const TargetType = z.enum(["user", "post", "comment", "message", "startup"]);
const Category = z
  .enum(["spam", "harassment", "fraud", "impersonation", "nsfw", "other"])
  .optional();

const Create = z.object({
  targetType: TargetType,
  targetId: z.string().min(1),
  reason: z.string().min(2).max(1000),
  category: Category,
});

// Resolves the underlying user for a non-user target so we can count distinct
// reporters against that user and apply the shadow-ban threshold.
async function resolveTargetUser(
  targetType: z.infer<typeof TargetType>,
  targetId: string
): Promise<string | null> {
  if (targetType === "user") return targetId;
  if (targetType === "post") {
    const p = await Post.findById(targetId).lean<{ author?: unknown }>();
    return p?.author ? toId(p.author) : null;
  }
  if (targetType === "startup") {
    const s = await Startup.findById(targetId).lean<{ owner?: unknown }>();
    return s?.owner ? toId(s.owner) : null;
  }
  // comment/message: not yet wired — caller stores raw target only.
  return null;
}

export async function reportTarget(input: z.infer<typeof Create>) {
  const ctx = await requireAuth();
  const data = Create.parse(input);
  if (!mongoose.Types.ObjectId.isValid(data.targetId)) {
    throw new Error("INVALID_ID");
  }
  if (data.targetType === "user" && data.targetId === ctx.userId) {
    throw new Error("CANNOT_REPORT_SELF");
  }

  const targetUser = await resolveTargetUser(data.targetType, data.targetId);

  try {
    await Report.create({
      reporter: ctx.userId,
      targetType: data.targetType,
      targetId: data.targetId,
      targetUser: targetUser ?? undefined,
      reason: data.reason,
      category: data.category ?? "other",
    });
  } catch (e) {
    // Duplicate (same reporter + same target) is treated as success — the
    // unique index in src/models/Report.ts prevents spam, and the user
    // shouldn't see a confusing error.
    const code = (e as { code?: number }).code;
    if (code !== 11000) throw e;
    return { ok: true, deduped: true };
  }

  if (targetUser) {
    const distinct: { _id: string }[] = await Report.aggregate([
      { $match: { targetUser: new mongoose.Types.ObjectId(targetUser) } },
      { $group: { _id: "$reporter" } },
    ]);
    const distinctCount = distinct.length;
    await User.updateOne({ _id: targetUser }, { $set: { reportCount: distinctCount } });
    if (distinctCount >= SHADOW_BAN_THRESHOLD) {
      const res = await User.updateOne(
        { _id: targetUser, shadowBanned: { $ne: true } },
        { $set: { shadowBanned: true, shadowBannedAt: new Date() } }
      );
      if (res.modifiedCount > 0) {
        await AdminAudit.create({
          admin: ctx.userId,
          action: "user.auto-shadow-ban",
          target: { type: "user", id: targetUser },
          meta: { distinctReporters: distinctCount, threshold: SHADOW_BAN_THRESHOLD },
        });
      }
    }
  }

  return { ok: true };
}

const ListReports = z.object({
  status: z.enum(["open", "dismissed", "actioned"]).optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

type ReportLean = {
  _id: unknown;
  targetType?: string;
  targetId?: unknown;
  targetUser?: { _id?: unknown; name?: string; email?: string; shadowBanned?: boolean } | unknown;
  reporter?: { _id?: unknown; name?: string; email?: string } | unknown;
  reason?: string;
  category?: string;
  status?: string;
  createdAt?: Date;
};

function isUserObj(
  v: unknown
): v is { _id?: unknown; name?: string; email?: string; shadowBanned?: boolean } {
  return !!v && typeof v === "object" && "_id" in v;
}

export async function adminListReports(input: z.infer<typeof ListReports>) {
  await requireAdmin();
  const { status = "open", page = 1, limit = 30 } = ListReports.parse(input);
  const query: Record<string, unknown> = { status };
  const total = await Report.countDocuments(query);
  const rows = await Report.find(query)
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate({ path: "reporter", select: "name email" })
    .populate({ path: "targetUser", select: "name email shadowBanned" })
    .lean<ReportLean[]>();
  return {
    total,
    page,
    limit,
    items: rows.map((r) => {
      const reporter = isUserObj(r.reporter) ? r.reporter : undefined;
      const target = isUserObj(r.targetUser) ? r.targetUser : undefined;
      return {
        id: toId(r._id),
        targetType: r.targetType ?? "",
        targetId: r.targetId ? toId(r.targetId) : "",
        targetUser: target
          ? {
              id: toId(target._id),
              name: target.name ?? "",
              email: target.email ?? "",
              shadowBanned: !!target.shadowBanned,
            }
          : null,
        reporter: reporter
          ? {
              id: toId(reporter._id),
              name: reporter.name ?? "",
              email: reporter.email ?? "",
            }
          : null,
        reason: r.reason ?? "",
        category: r.category ?? "other",
        status: r.status ?? "open",
        createdAt: r.createdAt ? r.createdAt.toISOString() : "",
      };
    }),
  };
}

const Resolve = z.object({
  reportId: z.string().min(1),
  decision: z.enum(["dismiss", "action"]),
  note: z.string().max(500).optional(),
  alsoShadowBan: z.boolean().optional(),
});

export async function adminResolveReport(input: z.infer<typeof Resolve>) {
  const ctx = await requireAdmin();
  const { reportId, decision, note, alsoShadowBan } = Resolve.parse(input);
  if (!mongoose.Types.ObjectId.isValid(reportId)) throw new Error("INVALID_ID");
  const report = await Report.findById(reportId);
  if (!report) throw new Error("NOT_FOUND");
  report.status = decision === "action" ? "actioned" : "dismissed";
  report.resolvedAt = new Date();
  report.resolvedBy = new mongoose.Types.ObjectId(ctx.userId);
  if (note) report.resolverNote = note;
  await report.save();
  await AdminAudit.create({
    admin: ctx.userId,
    action: `report.${decision}`,
    target: { type: "report", id: reportId },
    meta: { note },
  });
  if (alsoShadowBan && report.targetUser) {
    await User.updateOne(
      { _id: report.targetUser },
      { $set: { shadowBanned: true, shadowBannedAt: new Date() } }
    );
    await AdminAudit.create({
      admin: ctx.userId,
      action: "user.shadow-ban",
      target: { type: "user", id: toId(report.targetUser) },
      meta: { reportId },
    });
  }
  revalidatePath("/admin/reports");
  return { ok: true };
}

const Toggle = z.object({ userId: z.string().min(1), banned: z.boolean() });

export async function adminSetShadowBan(input: z.infer<typeof Toggle>) {
  const ctx = await requireAdmin();
  const { userId, banned } = Toggle.parse(input);
  if (!mongoose.Types.ObjectId.isValid(userId)) throw new Error("INVALID_ID");
  await User.updateOne(
    { _id: userId },
    banned
      ? { $set: { shadowBanned: true, shadowBannedAt: new Date() } }
      : { $set: { shadowBanned: false }, $unset: { shadowBannedAt: 1 } }
  );
  await AdminAudit.create({
    admin: ctx.userId,
    action: banned ? "user.shadow-ban" : "user.unshadow-ban",
    target: { type: "user", id: userId },
  });
  revalidatePath("/admin/reports");
  return { ok: true };
}
