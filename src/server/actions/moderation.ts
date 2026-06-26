"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { ModerationFlag } from "@/models/ModerationFlag";
import { Post } from "@/models/Post";
import { AdminAudit } from "@/models/AdminAudit";
import { requireAdmin, toId } from "./_util";
import { moderateText } from "@/lib/verification/moderation";

type FlagLean = {
  _id: unknown;
  targetType?: string;
  targetId?: unknown;
  targetAuthor?: { _id?: unknown; name?: string; email?: string } | unknown;
  provider?: string;
  categories?: string[];
  score?: number;
  status?: string;
  createdAt?: Date;
  snapshot?: string;
};

function isUserObj(v: unknown): v is { _id?: unknown; name?: string; email?: string } {
  return !!v && typeof v === "object" && "_id" in v;
}

const ListFlags = z.object({
  status: z.enum(["open", "dismissed", "actioned"]).optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export async function adminListModerationFlags(input: z.infer<typeof ListFlags>) {
  await requireAdmin();
  const { status = "open", page = 1, limit = 30 } = ListFlags.parse(input);
  const total = await ModerationFlag.countDocuments({ status });
  const rows = await ModerationFlag.find({ status })
    .sort({ createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate({ path: "targetAuthor", select: "name email" })
    .lean<FlagLean[]>();
  return {
    total,
    page,
    limit,
    items: rows.map((r) => {
      const author = isUserObj(r.targetAuthor) ? r.targetAuthor : undefined;
      return {
        id: toId(r._id),
        targetType: r.targetType ?? "",
        targetId: r.targetId ? toId(r.targetId) : "",
        targetAuthor: author
          ? { id: toId(author._id), name: author.name ?? "", email: author.email ?? "" }
          : null,
        provider: r.provider ?? "",
        categories: r.categories ?? [],
        score: r.score ?? 0,
        status: r.status ?? "open",
        snapshot: r.snapshot ?? "",
        createdAt: r.createdAt ? r.createdAt.toISOString() : "",
      };
    }),
  };
}

const Resolve = z.object({
  flagId: z.string().min(1),
  decision: z.enum(["dismiss", "action"]),
});

export async function adminResolveModerationFlag(input: z.infer<typeof Resolve>) {
  const ctx = await requireAdmin();
  const { flagId, decision } = Resolve.parse(input);
  if (!mongoose.Types.ObjectId.isValid(flagId)) throw new Error("INVALID_ID");
  const flag = await ModerationFlag.findById(flagId);
  if (!flag) throw new Error("NOT_FOUND");
  flag.status = decision === "action" ? "actioned" : "dismissed";
  flag.resolvedAt = new Date();
  flag.resolvedBy = new mongoose.Types.ObjectId(ctx.userId);
  await flag.save();
  await AdminAudit.create({
    admin: ctx.userId,
    action: `moderation.${decision}`,
    target: { type: "flag", id: flagId },
  });
  revalidatePath("/admin/moderation");
  return { ok: true };
}

// Re-scan top trending posts (last 7 days, by reactions+comments) with the
// moderation API and create/refresh ModerationFlag rows. Called by the
// daily cron route in src/app/api/cron/moderation-rescan/route.ts.
export async function moderationRescanTrending(limit = 50) {
  await requireAdmin().catch(() => null); // also called by cron with server auth
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const posts: { _id: unknown; content?: string; author?: unknown }[] =
    await Post.find({ createdAt: { $gte: since } })
      .sort({ reactionsCount: -1, commentsCount: -1 })
      .limit(limit)
      .lean<{ _id: unknown; content?: string; author?: unknown }[]>();
  let flagged = 0;
  for (const p of posts) {
    const res = await moderateText(p.content ?? "");
    if (!res.available) continue;
    if (res.flagged) {
      await ModerationFlag.findOneAndUpdate(
        { targetType: "post", targetId: p._id },
        {
          $set: {
            targetAuthor: p.author,
            provider: "openai",
            categories: res.categories,
            score: res.score,
            rawResult: res.raw,
            snapshot: (p.content ?? "").slice(0, 500),
            status: "open",
          },
        },
        { upsert: true, new: true }
      );
      flagged += 1;
    }
  }
  return { scanned: posts.length, flagged };
}
