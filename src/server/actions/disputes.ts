"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Booking, Dispute } from "@/models/Service";
import { AdminAudit } from "@/models/AdminAudit";
import { requireAuth, requireAdmin, timeAgo, toId } from "./_util";
import { dispatchNotification } from "./notifications";

type DisputeLean = {
  _id: unknown;
  booking?: { _id?: unknown; status?: string; priceAmount?: number; priceCurrency?: string; client?: unknown; professional?: unknown } | unknown;
  raisedBy?: unknown;
  raisedRole?: string;
  reason?: string;
  evidenceUrls?: string[];
  status?: string;
  resolution?: string;
  resolutionNote?: string;
  refundAmount?: number;
  resolvedBy?: unknown;
  resolvedAt?: Date;
  createdAt?: Date;
};

const Open = z.object({
  bookingId: z.string().min(1),
  reason: z.string().min(10).max(2000),
  evidenceUrls: z.array(z.string().url()).max(10).optional(),
});

// Phase 6.7 — raise a dispute. Allowed once funds are at stake (any active or
// delivered state). Funds remain held until admin resolves; the booking is
// flipped to `disputed` so neither party can complete or cancel unilaterally.
export async function openDispute(input: z.infer<typeof Open>) {
  const ctx = await requireAuth();
  const data = Open.parse(input);
  if (!mongoose.Types.ObjectId.isValid(data.bookingId)) throw new Error("INVALID_ID");
  const b = await Booking.findById(data.bookingId);
  if (!b) throw new Error("NOT_FOUND");
  const isClient = toId(b.client) === ctx.userId;
  const isPro = toId(b.professional) === ctx.userId;
  if (!isClient && !isPro) throw new Error("FORBIDDEN");
  if (!["accepted", "in-progress", "delivered"].includes(b.status)) {
    throw new Error("BAD_STATE");
  }
  const existing = await Dispute.findOne({ booking: data.bookingId });
  if (existing) throw new Error("ALREADY_DISPUTED");

  const d = await Dispute.create({
    booking: b._id,
    raisedBy: ctx.userId,
    raisedRole: isClient ? "client" : "professional",
    reason: data.reason,
    evidenceUrls: data.evidenceUrls ?? [],
    status: "open",
  });
  b.status = "disputed";
  await b.save();

  const otherParty = isClient ? toId(b.professional) : toId(b.client);
  await dispatchNotification({
    userId: otherParty,
    type: "bookingDisputed",
    payload: {
      title: "Booking is in dispute",
      body: data.reason.slice(0, 140),
      url: `/bookings/${toId(b._id)}`,
      actorId: ctx.userId,
      meta: { bookingId: toId(b._id), disputeId: toId(d._id) },
    },
  });

  revalidatePath(`/bookings/${toId(b._id)}`);
  revalidatePath("/admin/disputes");
  return { id: toId(d._id) };
}

// === Admin surface (Phase 6.7) ===

export async function adminListDisputes(status: "open" | "investigating" | "resolved" = "open") {
  await requireAdmin();
  const rows = await Dispute.find({ status })
    .sort({ createdAt: -1 })
    .populate({
      path: "booking",
      select: "status priceAmount priceCurrency client professional service",
      populate: [
        { path: "client", select: "name avatarUrl" },
        { path: "professional", select: "name avatarUrl" },
        { path: "service", select: "title" },
      ],
    })
    .populate({ path: "raisedBy", select: "name avatarUrl" })
    .lean<DisputeLean[]>();

  return rows.map((d) => {
    const b = d.booking && typeof d.booking === "object" && "status" in (d.booking as object)
      ? (d.booking as {
          _id?: unknown;
          status?: string;
          priceAmount?: number;
          priceCurrency?: string;
          client?: { _id?: unknown; name?: string; avatarUrl?: string };
          professional?: { _id?: unknown; name?: string; avatarUrl?: string };
          service?: { _id?: unknown; title?: string };
        })
      : undefined;
    return {
      id: toId(d._id),
      reason: d.reason ?? "",
      status: (d.status as "open" | "investigating" | "resolved") ?? "open",
      raisedRole: (d.raisedRole as "client" | "professional") ?? "client",
      evidenceUrls: d.evidenceUrls ?? [],
      createdAgo: d.createdAt ? timeAgo(d.createdAt) : "",
      booking: b
        ? {
            id: toId(b._id),
            status: b.status,
            priceAmount: b.priceAmount ?? 0,
            currency: b.priceCurrency ?? "INR",
            client: b.client ? { id: toId(b.client._id), name: b.client.name ?? "Founder" } : null,
            professional: b.professional
              ? { id: toId(b.professional._id), name: b.professional.name ?? "Professional" }
              : null,
            service: b.service ? { id: toId(b.service._id), title: b.service.title ?? "Service" } : null,
          }
        : null,
    };
  });
}

const Resolve = z.object({
  disputeId: z.string().min(1),
  resolution: z.enum(["full-refund", "partial-refund", "release-to-professional"]),
  refundAmount: z.number().int().nonnegative().optional(),
  note: z.string().max(2000).optional(),
});

export async function adminResolveDispute(input: z.infer<typeof Resolve>) {
  const ctx = await requireAdmin();
  const data = Resolve.parse(input);
  const d = await Dispute.findById(data.disputeId);
  if (!d) throw new Error("NOT_FOUND");
  if (d.status === "resolved") throw new Error("ALREADY_RESOLVED");

  const b = await Booking.findById(d.booking);
  if (!b) throw new Error("BOOKING_GONE");

  d.status = "resolved";
  d.resolution = data.resolution;
  d.resolutionNote = data.note;
  d.resolvedBy = new mongoose.Types.ObjectId(ctx.userId);
  d.resolvedAt = new Date();

  // Settle escrow + booking. Phase 7.4 — the actual provider refund/transfer
  // happens after the status flip so the UI reflects the admin decision
  // immediately; provider errors are logged and replayable from admin.
  const heldBeforeAction = b.escrowState === "held";
  if (data.resolution === "full-refund") {
    d.refundAmount = b.priceAmount ?? 0;
    b.status = "cancelled";
    b.cancelledAt = new Date();
    b.cancelReason = "Resolved as full refund.";
  } else if (data.resolution === "partial-refund") {
    const amount = Math.min(data.refundAmount ?? 0, b.priceAmount ?? 0);
    d.refundAmount = amount;
    b.status = "completed";
    b.completedAt = new Date();
  } else {
    d.refundAmount = 0;
    b.status = "completed";
    b.completedAt = new Date();
  }

  await d.save();
  await b.save();

  if (heldBeforeAction) {
    try {
      if (data.resolution === "full-refund") {
        const { refundBookingEscrow } = await import("@/server/actions/escrow");
        await refundBookingEscrow(toId(b._id));
      } else if (data.resolution === "partial-refund") {
        const amount = Math.min(data.refundAmount ?? 0, b.priceAmount ?? 0);
        const { refundBookingEscrow } = await import("@/server/actions/escrow");
        await refundBookingEscrow(toId(b._id), amount);
      } else {
        const { releaseBookingEscrow } = await import("@/server/actions/escrow");
        await releaseBookingEscrow(toId(b._id));
      }
    } catch (err) {
      console.error("[disputes] escrow settlement failed", err);
    }
  }
  await AdminAudit.create({
    admin: ctx.userId,
    action: `dispute.${data.resolution}`,
    target: { type: "dispute", id: data.disputeId },
    meta: { bookingId: toId(b._id), refundAmount: d.refundAmount, note: data.note },
  });

  await Promise.all([
    dispatchNotification({
      userId: toId(b.client),
      type: "bookingDisputeResolved",
      payload: {
        title: "Dispute resolved",
        body: `Outcome: ${data.resolution}.`,
        url: `/bookings/${toId(b._id)}`,
        meta: { bookingId: toId(b._id), resolution: data.resolution },
      },
    }),
    dispatchNotification({
      userId: toId(b.professional),
      type: "bookingDisputeResolved",
      payload: {
        title: "Dispute resolved",
        body: `Outcome: ${data.resolution}.`,
        url: `/bookings/${toId(b._id)}`,
        meta: { bookingId: toId(b._id), resolution: data.resolution },
      },
    }),
  ]);

  revalidatePath(`/bookings/${toId(b._id)}`);
  revalidatePath("/admin/disputes");
  return { ok: true };
}

export async function adminMarkInvestigating(disputeId: string) {
  const ctx = await requireAdmin();
  if (!mongoose.Types.ObjectId.isValid(disputeId)) throw new Error("INVALID_ID");
  await Dispute.updateOne({ _id: disputeId }, { $set: { status: "investigating" } });
  await AdminAudit.create({
    admin: ctx.userId,
    action: "dispute.investigating",
    target: { type: "dispute", id: disputeId },
  });
  revalidatePath("/admin/disputes");
  return { ok: true };
}
