"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Startup } from "@/models/Startup";
import { User } from "@/models/User";
import { requireAuth, toId } from "./_util";

type MilestoneLean = {
  _id?: unknown;
  title?: string;
  description?: string;
  targetDate?: Date;
  status?: "planned" | "in-progress" | "achieved";
  achievedAt?: Date;
  verifiedByInvestors?: number;
  proofUrl?: string;
};

type StartupLean = {
  _id: unknown;
  name?: string;
  stage?: string;
  interestedCount?: number;
  milestones?: MilestoneLean[];
  visibility?: "public" | "investor-only" | "unlisted";
};

export async function getOwnStartup() {
  const ctx = await requireAuth();
  const [s, me] = await Promise.all([
    Startup.findOne({ owner: ctx.userId })
      .sort({ createdAt: 1 })
      .lean<StartupLean>(),
    User.findById(ctx.userId)
      .select("verification verified")
      .lean<{ verification?: { status?: string }; verified?: boolean }>(),
  ]);
  if (!s) return null;
  const milestones = (s.milestones ?? []).map((m) => ({
    id: toId(m._id),
    title: m.title ?? "Milestone",
    description: m.description ?? "",
    status: m.status ?? "planned",
    targetDate: m.targetDate ? m.targetDate.toISOString() : null,
    achievedAt: m.achievedAt ? m.achievedAt.toISOString() : null,
    verifiedByInvestors: m.verifiedByInvestors ?? 0,
    proofUrl: m.proofUrl,
  }));
  const achieved = milestones.filter((m) => m.status === "achieved").length;
  return {
    id: toId(s._id),
    name: s.name ?? "My Startup",
    stage: s.stage ?? "—",
    followedByInvestors: s.interestedCount ?? 0,
    visibility: s.visibility ?? "public",
    ownerVerified:
      me?.verification?.status === "verified" || !!me?.verified,
    milestones,
    progress: { achieved, total: milestones.length },
  };
}

const AddMilestone = z.object({
  title: z.string().min(1).max(200),
  description: z.string().max(2000).optional(),
  targetDate: z.string().datetime().optional(),
  status: z.enum(["planned", "in-progress", "achieved"]).optional(),
});

export async function addMilestone(input: z.infer<typeof AddMilestone>) {
  const ctx = await requireAuth();
  const data = AddMilestone.parse(input);
  const s = await Startup.findOne({ owner: ctx.userId });
  if (!s) throw new Error("NO_STARTUP");
  s.milestones.push({
    title: data.title,
    description: data.description,
    targetDate: data.targetDate ? new Date(data.targetDate) : undefined,
    status: data.status ?? "planned",
  });
  await s.save();
  revalidatePath("/my-startup");
  return { ok: true };
}

const UpdateMilestone = z.object({
  id: z.string().min(1),
  patch: z.object({
    title: z.string().min(1).max(200).optional(),
    description: z.string().max(2000).optional(),
    targetDate: z.string().datetime().nullable().optional(),
    status: z.enum(["planned", "in-progress", "achieved"]).optional(),
  }),
});

export async function updateMilestone(input: z.infer<typeof UpdateMilestone>) {
  const ctx = await requireAuth();
  const { id, patch } = UpdateMilestone.parse(input);
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("INVALID_ID");
  const s = await Startup.findOne({ owner: ctx.userId });
  if (!s) throw new Error("NO_STARTUP");
  const m = s.milestones.id(id);
  if (!m) throw new Error("NOT_FOUND");
  if (patch.title !== undefined) m.title = patch.title;
  if (patch.description !== undefined) m.description = patch.description;
  if (patch.status !== undefined) {
    m.status = patch.status;
    if (patch.status === "achieved" && !m.achievedAt) m.achievedAt = new Date();
  }
  if (patch.targetDate !== undefined)
    m.targetDate = patch.targetDate ? new Date(patch.targetDate) : undefined;
  await s.save();
  revalidatePath("/my-startup");
  return { ok: true };
}

const SetVisibility = z.object({
  visibility: z.enum(["public", "investor-only", "unlisted"]),
});

// Phase 4 acceptance: a founder cannot publish a Public listing until
// verified (Unlisted is allowed pre-verification, investor-only counts as
// publishing for the rule below). Returns VERIFICATION_REQUIRED so the UI
// can soft-redirect to the verification flow.
export async function setStartupVisibility(input: z.infer<typeof SetVisibility>) {
  const ctx = await requireAuth();
  const { visibility } = SetVisibility.parse(input);
  if (visibility !== "unlisted") {
    const me = await User.findById(ctx.userId)
      .select("verification verified role")
      .lean<{ verification?: { status?: string }; verified?: boolean; role?: string }>();
    const ok = me?.verification?.status === "verified" || !!me?.verified;
    if (!ok) throw new Error("VERIFICATION_REQUIRED");
  }
  const s = await Startup.findOne({ owner: ctx.userId });
  if (!s) throw new Error("NO_STARTUP");
  s.visibility = visibility;
  await s.save();
  revalidatePath("/my-startup");
  return { ok: true, visibility };
}

const AttachProof = z.object({
  id: z.string().min(1),
  fileUrl: z.string().url(),
});

export async function attachMilestoneProof(input: z.infer<typeof AttachProof>) {
  const ctx = await requireAuth();
  const { id, fileUrl } = AttachProof.parse(input);
  const s = await Startup.findOne({ owner: ctx.userId });
  if (!s) throw new Error("NO_STARTUP");
  const m = s.milestones.id(id);
  if (!m) throw new Error("NOT_FOUND");
  m.proofUrl = fileUrl;
  if (m.status !== "achieved") {
    m.status = "achieved";
    m.achievedAt = new Date();
  }
  await s.save();
  revalidatePath("/my-startup");
  return { ok: true };
}
