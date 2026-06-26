"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Interest } from "@/models/Interest";
import { Startup } from "@/models/Startup";
import { User } from "@/models/User";
import { requireAuth, timeAgo, toId } from "./_util";
import { dispatchNotification } from "./notifications";

export type DealDTO = {
  id: string;
  startupId: string;
  name: string;
  sector: string;
  status: "watching" | "interested" | "in-discussion" | "soft-committed" | "committed" | "passed";
  raising: string;
  meta?: string;
};

function fmtMoney(n?: number) {
  if (!n) return "—";
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(1)}Cr`;
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(0)}L`;
  return `₹${n.toLocaleString()}`;
}

export async function getDealKanban() {
  const ctx = await requireAuth();
  const rows = await Interest.find({ investor: ctx.userId })
    .sort({ updatedAt: -1 })
    .populate({ path: "startup", select: "name sector askAmount" })
    .lean<{
      _id: unknown;
      status?: DealDTO["status"];
      updatedAt?: Date;
      amount?: number;
      startup?: { _id?: unknown; name?: string; sector?: string; askAmount?: number };
    }[]>();
  const deals: DealDTO[] = rows
    .filter((r) => r.startup)
    .map((r) => ({
      id: toId(r._id),
      startupId: toId(r.startup?._id),
      name: r.startup?.name ?? "Untitled",
      sector: r.startup?.sector ?? "—",
      status: r.status ?? "interested",
      raising: fmtMoney(r.startup?.askAmount),
      meta: r.updatedAt ? `Updated ${timeAgo(r.updatedAt)}` : undefined,
    }));
  return deals;
}

const SetStatus = z.object({
  startupId: z.string().min(1),
  status: z.enum([
    "watching",
    "interested",
    "in-discussion",
    "soft-committed",
    "committed",
    "passed",
  ]),
});

export async function setInterestStatus(input: z.infer<typeof SetStatus>) {
  const ctx = await requireAuth();
  const { startupId, status } = SetStatus.parse(input);
  if (!mongoose.Types.ObjectId.isValid(startupId)) throw new Error("INVALID_ID");
  const existing = await Interest.findOne({ investor: ctx.userId, startup: startupId });
  const isNew = !existing;
  if (isNew) {
    await Interest.create({ investor: ctx.userId, startup: startupId, status });
    await Startup.updateOne({ _id: startupId }, { $inc: { interestedCount: 1 } });
  } else {
    existing.status = status;
    await existing.save();
  }

  // Notify the founder when a *new* expression of interest lands, or when an
  // investor escalates to soft-committed/committed (those are signal-worthy).
  const notifyStatuses: Array<typeof status> = ["interested", "in-discussion", "soft-committed", "committed"];
  if (isNew || notifyStatuses.includes(status)) {
    const startup = await Startup.findById(startupId)
      .select("name owner")
      .lean<{ _id: unknown; name?: string; owner?: unknown }>();
    const founderId = startup?.owner ? toId(startup.owner) : "";
    if (founderId && founderId !== ctx.userId) {
      const investor = await User.findById(ctx.userId)
        .select("name investor")
        .lean<{ name?: string; investor?: { firm?: string } }>();
      const investorLabel = investor?.investor?.firm
        ? `${investor.name ?? "An investor"} (${investor.investor.firm})`
        : investor?.name ?? "An investor";
      const label =
        status === "soft-committed"
          ? "soft-committed to"
          : status === "committed"
          ? "committed to"
          : status === "in-discussion"
          ? "wants to discuss"
          : "expressed interest in";
      await dispatchNotification({
        userId: founderId,
        type: "interest",
        payload: {
          title: `${investorLabel} ${label} ${startup?.name ?? "your startup"}`,
          body: "Open your dashboard to respond.",
          url: `/my-startup`,
          actorId: ctx.userId,
          meta: { startupId, status },
        },
        pushPayload: {
          title: `Interest: ${investorLabel}`,
          body: `${label} ${startup?.name ?? "your startup"}`,
          url: "/my-startup",
          tag: `interest-${startupId}`,
        },
      });
    }
  }

  revalidatePath("/home");
  return { ok: true };
}

export async function getNewDealFlow(limit = 5) {
  const ctx = await requireAuth();
  const me = await User.findById(ctx.userId)
    .select("investor")
    .lean<{ investor?: { sectors?: string[] } }>();
  const sectors = me?.investor?.sectors ?? [];
  const since = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const query: Record<string, unknown> = { visibility: "public", createdAt: { $gte: since } };
  if (sectors.length) query.sector = { $in: sectors };
  const rows = await Startup.find(query)
    .sort({ createdAt: -1 })
    .limit(limit)
    .lean<{ _id: unknown; name?: string; sector?: string; askAmount?: number }[]>();
  return rows.map((s) => ({
    id: toId(s._id),
    name: s.name ?? "Untitled",
    sector: s.sector ?? "—",
    ask: fmtMoney(s.askAmount),
  }));
}

export async function getInvestorStats() {
  const ctx = await requireAuth();
  const [watching, soft, closed] = await Promise.all([
    Interest.countDocuments({ investor: ctx.userId, status: { $in: ["watching", "interested"] } }),
    Interest.aggregate([
      { $match: { investor: new mongoose.Types.ObjectId(ctx.userId), status: "soft-committed" } },
      { $group: { _id: null, total: { $sum: "$amount" } } },
    ]),
    Interest.countDocuments({ investor: ctx.userId, status: "committed" }),
  ]);
  const softTotal = (soft[0]?.total as number | undefined) ?? 0;
  return {
    watching: String(watching),
    softCommitted: fmtMoney(softTotal),
    closed: String(closed),
  };
}
