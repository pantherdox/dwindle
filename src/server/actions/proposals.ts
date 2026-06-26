"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Proposal, Booking } from "@/models/Service";
import { Conversation } from "@/models/Conversation";
import { User } from "@/models/User";
import { requireAuth, timeAgo, toId } from "./_util";
import { dispatchNotification } from "./notifications";

const PROPOSAL_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;
const DEFAULT_PLATFORM_FEE_BPS = 1000;

type Mini = { _id?: unknown; name?: string; avatarUrl?: string };
function pickUser(v: unknown): Mini | undefined {
  return v && typeof v === "object" && "name" in (v as object) ? (v as Mini) : undefined;
}

type ProposalLean = {
  _id: unknown;
  client?: unknown;
  title?: string;
  brief?: string;
  category?: string;
  budgetMin?: number;
  budgetMax?: number;
  currency?: string;
  targetRole?: string;
  expiresAt?: Date;
  status?: string;
  replies?: {
    _id?: unknown;
    professional?: unknown;
    scope?: string;
    price?: number;
    currency?: string;
    timelineDays?: number;
    status?: string;
    submittedAt?: Date;
  }[];
  awardedTo?: unknown;
  awardedBooking?: unknown;
  createdAt?: Date;
};

function toProposalDTO(p: ProposalLean) {
  const client = pickUser(p.client);
  return {
    id: toId(p._id),
    title: p.title ?? "Brief",
    brief: p.brief ?? "",
    category: p.category ?? "",
    budgetMin: p.budgetMin ?? 0,
    budgetMax: p.budgetMax ?? 0,
    currency: p.currency ?? "INR",
    targetRole: (p.targetRole as "lawyer" | "ca" | "any") ?? "any",
    status: (p.status as "open" | "awarded" | "expired" | "cancelled") ?? "open",
    expiresAt: p.expiresAt ? p.expiresAt.toISOString() : "",
    expiresIn: p.expiresAt
      ? `${Math.max(0, Math.round((p.expiresAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)))}d`
      : "",
    createdAgo: p.createdAt ? timeAgo(p.createdAt) : "",
    client: client
      ? { id: toId(client._id), name: client.name ?? "Founder", avatarUrl: client.avatarUrl }
      : null,
    awardedTo: p.awardedTo ? toId(p.awardedTo) : null,
    awardedBooking: p.awardedBooking ? toId(p.awardedBooking) : null,
    replies: (p.replies ?? []).map((r) => {
      const pro = pickUser(r.professional);
      return {
        id: toId(r._id),
        professional: pro
          ? { id: toId(pro._id), name: pro.name ?? "Professional", avatarUrl: pro.avatarUrl }
          : null,
        scope: r.scope ?? "",
        price: r.price ?? 0,
        currency: r.currency ?? "INR",
        timelineDays: r.timelineDays ?? 0,
        status: (r.status as "submitted" | "withdrawn" | "rejected" | "accepted") ?? "submitted",
        submittedAgo: r.submittedAt ? timeAgo(r.submittedAt) : "",
      };
    }),
  };
}

export type ProposalDTO = ReturnType<typeof toProposalDTO>;

const CreateProposal = z.object({
  title: z.string().min(4).max(140),
  brief: z.string().min(20).max(4000),
  category: z.string().max(60).optional(),
  budgetMin: z.number().int().nonnegative().optional(),
  budgetMax: z.number().int().positive().optional(),
  currency: z.enum(["INR", "USD"]).default("INR"),
  targetRole: z.enum(["lawyer", "ca", "any"]).default("any"),
});

export async function createProposal(input: z.infer<typeof CreateProposal>) {
  const ctx = await requireAuth();
  const data = CreateProposal.parse(input);
  if (data.budgetMin !== undefined && data.budgetMax !== undefined && data.budgetMax < data.budgetMin) {
    throw new Error("BUDGET_RANGE_INVALID");
  }
  const p = await Proposal.create({
    client: ctx.userId,
    title: data.title,
    brief: data.brief,
    category: data.category,
    budgetMin: data.budgetMin,
    budgetMax: data.budgetMax,
    currency: data.currency,
    targetRole: data.targetRole,
    expiresAt: new Date(Date.now() + PROPOSAL_LIFETIME_MS),
  });
  revalidatePath("/proposals");
  return { id: toId(p._id) };
}

const ListProposals = z.object({
  scope: z.enum(["mine", "open", "respond"]).default("open"),
  category: z.string().optional(),
});

export async function listProposals(input: z.infer<typeof ListProposals> = { scope: "open" }) {
  const ctx = await requireAuth();
  const { scope, category } = ListProposals.parse(input);
  const query: Record<string, unknown> = {};
  if (scope === "mine") query.client = ctx.userId;
  else if (scope === "respond") {
    query.status = "open";
    query.expiresAt = { $gt: new Date() };
    if (ctx.role === "lawyer" || ctx.role === "ca") {
      query.$or = [{ targetRole: ctx.role }, { targetRole: "any" }];
    }
  } else {
    query.status = "open";
    query.expiresAt = { $gt: new Date() };
  }
  if (category) query.category = category;

  const rows = await Proposal.find(query)
    .sort({ createdAt: -1 })
    .limit(50)
    .populate({ path: "client", select: "name avatarUrl" })
    .populate({ path: "replies.professional", select: "name avatarUrl" })
    .lean<ProposalLean[]>();
  return rows.map(toProposalDTO);
}

export async function getProposal(id: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const p = await Proposal.findById(id)
    .populate({ path: "client", select: "name avatarUrl" })
    .populate({ path: "replies.professional", select: "name avatarUrl" })
    .lean<ProposalLean>();
  if (!p) return null;

  const dto = toProposalDTO(p);
  // Non-owner professionals only see their own reply, not competitors'.
  if (toId(p.client) !== ctx.userId && ctx.role !== "admin") {
    dto.replies = dto.replies.filter((r) => r.professional?.id === ctx.userId);
  }
  return dto;
}

const SubmitReply = z.object({
  proposalId: z.string().min(1),
  scope: z.string().min(20).max(2000),
  price: z.number().positive().max(10_000_000),
  currency: z.enum(["INR", "USD"]).default("INR"),
  timelineDays: z.number().int().min(1).max(365),
});

// Phase 7.3 — free-tier pros get a monthly cap on outbound proposals.
// Consultant Pro removes the cap (feature key `proposals.unlimited`).
const FREE_MONTHLY_REPLY_CAP = 5;

export async function submitProposalReply(input: z.infer<typeof SubmitReply>) {
  const ctx = await requireAuth();
  if (ctx.role !== "lawyer" && ctx.role !== "ca") {
    throw new Error("NOT_A_PROFESSIONAL");
  }
  const data = SubmitReply.parse(input);
  const p = await Proposal.findById(data.proposalId);
  if (!p) throw new Error("NOT_FOUND");
  if (p.status !== "open") throw new Error("PROPOSAL_CLOSED");
  if (p.expiresAt && p.expiresAt.getTime() < Date.now()) throw new Error("PROPOSAL_EXPIRED");
  if (p.targetRole && p.targetRole !== "any" && p.targetRole !== ctx.role) {
    throw new Error("ROLE_MISMATCH");
  }
  const existing = (p.replies ?? []).find(
    (r: { professional?: unknown }) => toId(r.professional) === ctx.userId
  );
  if (existing) throw new Error("ALREADY_REPLIED");

  // Plan gate: free pros are capped at FREE_MONTHLY_REPLY_CAP per month. We
  // only count replies in the current calendar month. `requirePlan` is the
  // hard gate; the per-month count check stops the throw at the soft cap.
  const { userPlan } = await import("@/lib/payments/gating");
  const { planAllows } = await import("@/lib/payments/plans");
  const plan = await userPlan(ctx.userId);
  if (!planAllows(plan, "proposals.unlimited")) {
    const monthStart = new Date();
    monthStart.setDate(1);
    monthStart.setHours(0, 0, 0, 0);
    const monthCount = await Proposal.countDocuments({
      "replies.professional": ctx.userId,
      "replies.submittedAt": { $gte: monthStart },
    });
    if (monthCount >= FREE_MONTHLY_REPLY_CAP) {
      const { trackGateHit } = await import("@/lib/payments/gating");
      await trackGateHit({
        feature: "proposals.unlimited",
        currentPlan: plan,
        requiredPlans: ["consultant-pro", "enterprise"],
        surface: "action",
        userId: ctx.userId,
      }).catch(() => {});
      throw new Error("PAYWALL_proposals.unlimited");
    }
  }
  p.replies.push({
    professional: new mongoose.Types.ObjectId(ctx.userId),
    scope: data.scope,
    price: data.price,
    currency: data.currency,
    timelineDays: data.timelineDays,
    status: "submitted",
  });
  await p.save();
  const me = await User.findById(ctx.userId).select("name").lean<{ name?: string }>();
  await dispatchNotification({
    userId: toId(p.client),
    type: "proposalReply",
    payload: {
      title: `${me?.name ?? "A professional"} responded to your brief`,
      body: data.scope.slice(0, 140),
      url: `/proposals/${toId(p._id)}`,
      actorId: ctx.userId,
      meta: { proposalId: toId(p._id) },
    },
  });
  revalidatePath(`/proposals/${toId(p._id)}`);
  return { ok: true };
}

const Award = z.object({ proposalId: z.string().min(1), replyId: z.string().min(1) });

// Picks a reply and converts it into a booking. Briefs without an explicit
// service get a synthetic snapshot priced from the reply itself; the booking
// runs through the same state machine as a direct service booking.
export async function awardProposal(input: z.infer<typeof Award>) {
  const ctx = await requireAuth();
  const { proposalId, replyId } = Award.parse(input);
  const p = await Proposal.findById(proposalId);
  if (!p) throw new Error("NOT_FOUND");
  if (toId(p.client) !== ctx.userId) throw new Error("FORBIDDEN");
  if (p.status !== "open") throw new Error("ALREADY_AWARDED");

  const reply = p.replies.id(replyId);
  if (!reply) throw new Error("REPLY_NOT_FOUND");
  if (reply.status !== "submitted") throw new Error("REPLY_NOT_ACTIVE");

  const proId = toId(reply.professional);
  reply.status = "accepted";
  for (const other of p.replies) {
    if (toId(other._id) !== toId(reply._id) && other.status === "submitted") {
      other.status = "rejected";
    }
  }

  const booking = await Booking.create({
    client: ctx.userId,
    professional: proId,
    status: "requested",
    source: "proposal",
    proposal: p._id,
    notes: `Awarded from brief: ${p.title}\n\n${reply.scope}`,
    priceAmount: reply.price,
    priceCurrency: reply.currency ?? "INR",
    platformFeeBps: DEFAULT_PLATFORM_FEE_BPS,
    escrowState: "unfunded",
    autoCancelAt: new Date(Date.now() + 48 * 60 * 60 * 1000),
  });

  const conv = await Conversation.create({
    participants: [ctx.userId, proId],
    isGroup: true,
    title: `Brief: ${p.title.slice(0, 40)}`,
    requestPending: false,
    kind: "booking",
    booking: booking._id,
  });
  booking.conversation = conv._id;
  await booking.save();

  p.status = "awarded";
  p.awardedTo = new mongoose.Types.ObjectId(proId);
  p.awardedBooking = booking._id;
  await p.save();

  await dispatchNotification({
    userId: proId,
    type: "proposalAwarded",
    payload: {
      title: "Your proposal was accepted",
      body: `${p.title} — accept the booking within 48 hours.`,
      url: `/bookings/${toId(booking._id)}`,
      actorId: ctx.userId,
      meta: { proposalId: toId(p._id), bookingId: toId(booking._id) },
    },
  });

  revalidatePath(`/proposals/${toId(p._id)}`);
  revalidatePath("/bookings");
  return { bookingId: toId(booking._id) };
}

export async function cancelProposal(proposalId: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(proposalId)) throw new Error("INVALID_ID");
  const p = await Proposal.findById(proposalId);
  if (!p) throw new Error("NOT_FOUND");
  if (toId(p.client) !== ctx.userId) throw new Error("FORBIDDEN");
  if (p.status !== "open") throw new Error("BAD_STATE");
  p.status = "cancelled";
  await p.save();
  revalidatePath("/proposals");
  return { ok: true };
}
