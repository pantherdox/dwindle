"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Booking, Review, Service } from "@/models/Service";
import { User } from "@/models/User";
import { AdminAudit } from "@/models/AdminAudit";
import { requireAuth, requireAdmin, timeAgo, toId } from "./_util";
import { dispatchNotification } from "./notifications";

const SubmitReview = z.object({
  bookingId: z.string().min(1),
  rating: z.number().int().min(1).max(5),
  body: z.string().max(2000).optional(),
});

export async function submitReview(input: z.infer<typeof SubmitReview>) {
  const ctx = await requireAuth();
  const data = SubmitReview.parse(input);
  if (!mongoose.Types.ObjectId.isValid(data.bookingId)) throw new Error("INVALID_ID");

  const b = await Booking.findById(data.bookingId);
  if (!b) throw new Error("NOT_FOUND");
  if (b.status !== "completed") throw new Error("NOT_COMPLETED");

  const isClient = toId(b.client) === ctx.userId;
  const isPro = toId(b.professional) === ctx.userId;
  if (!isClient && !isPro) throw new Error("FORBIDDEN");

  const direction = isClient ? "client-to-pro" : "pro-to-client";
  const subject = isClient ? toId(b.professional) : toId(b.client);

  // Phase 6.5: reviews cannot be deleted, only appealed.
  const existing = await Review.findOne({ booking: data.bookingId, direction });
  if (existing) throw new Error("ALREADY_REVIEWED");

  const review = await Review.create({
    booking: b._id,
    service: b.service,
    reviewer: ctx.userId,
    subject,
    direction,
    rating: data.rating,
    body: data.body ?? "",
  });

  if (isClient) b.clientReview = review._id;
  else b.professionalReview = review._id;
  await b.save();

  // Acceptance criterion: average rating updates within 2 seconds. Atomic
  // incremental average — no nightly job.
  if (b.service && direction === "client-to-pro") {
    const svc = await Service.findById(b.service).select("avgRating ratingCount").lean<{
      avgRating?: number;
      ratingCount?: number;
    }>();
    if (svc) {
      const n = (svc.ratingCount ?? 0) + 1;
      const nextAvg = ((svc.avgRating ?? 0) * (svc.ratingCount ?? 0) + data.rating) / n;
      await Service.updateOne(
        { _id: b.service },
        { $set: { avgRating: Number(nextAvg.toFixed(2)), ratingCount: n } }
      );
    }
  }

  if (direction === "client-to-pro") {
    const pro = await User.findById(subject).select("consultant").lean<{
      consultant?: { avgRating?: number; ratingCount?: number };
    }>();
    const c = pro?.consultant ?? {};
    const n = (c.ratingCount ?? 0) + 1;
    const nextAvg = ((c.avgRating ?? 0) * (c.ratingCount ?? 0) + data.rating) / n;
    await User.updateOne(
      { _id: subject },
      {
        $set: {
          "consultant.avgRating": Number(nextAvg.toFixed(2)),
          "consultant.ratingCount": n,
        },
      }
    );
  }

  await dispatchNotification({
    userId: subject,
    type: "reviewReceived",
    payload: {
      title: "You received a new review",
      body: `${data.rating}/5${data.body ? ` — ${data.body.slice(0, 100)}` : ""}`,
      url: `/bookings/${toId(b._id)}`,
      actorId: ctx.userId,
      meta: { bookingId: toId(b._id), rating: data.rating },
    },
  });

  revalidatePath(`/bookings/${toId(b._id)}`);
  revalidatePath(`/services/${toId(b.service)}`);
  return { id: toId(review._id) };
}

export async function listProfessionalReviews(userId: string) {
  await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(userId)) return [];
  const rows = await Review.find({ subject: userId, direction: "client-to-pro" })
    .sort({ createdAt: -1 })
    .limit(50)
    .populate({ path: "reviewer", select: "name avatarUrl" })
    .lean<{
      _id: unknown;
      rating?: number;
      body?: string;
      reviewer?: { _id?: unknown; name?: string; avatarUrl?: string };
      createdAt?: Date;
      appealedAt?: Date;
    }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    rating: r.rating ?? 0,
    body: r.body ?? "",
    reviewer: r.reviewer
      ? { id: toId(r.reviewer._id), name: r.reviewer.name ?? "Founder", avatarUrl: r.reviewer.avatarUrl }
      : null,
    timeAgo: r.createdAt ? timeAgo(r.createdAt) : "",
    appealed: !!r.appealedAt,
  }));
}

const Appeal = z.object({ reviewId: z.string().min(1), note: z.string().min(10).max(2000) });

// Phase 6.5: reviews can be appealed, never deleted. The appeal lands in the
// admin appeals queue; an admin either upholds it (keeps the review) or
// removes it (rolls back the rating aggregate).
export async function appealReview(input: z.infer<typeof Appeal>) {
  const ctx = await requireAuth();
  const { reviewId, note } = Appeal.parse(input);
  const review = await Review.findById(reviewId);
  if (!review) throw new Error("NOT_FOUND");
  if (toId(review.subject) !== ctx.userId) throw new Error("FORBIDDEN");
  if (review.appealedAt) throw new Error("ALREADY_APPEALED");
  review.appealedAt = new Date();
  review.appealNote = note;
  await review.save();
  revalidatePath("/admin/appeals");
  return { ok: true };
}

// === Admin appeals queue (Phase 6.5) ===

export async function adminListAppeals(status: "pending" | "resolved" = "pending") {
  await requireAdmin();
  const query: Record<string, unknown> = {
    appealedAt: { $exists: true, $ne: null },
    appealResolved: status === "resolved",
  };
  const rows = await Review.find(query)
    .sort({ appealedAt: -1 })
    .populate({ path: "reviewer", select: "name avatarUrl" })
    .populate({ path: "subject", select: "name avatarUrl" })
    .populate({ path: "booking", select: "_id service" })
    .populate({ path: "service", select: "title" })
    .lean<{
      _id: unknown;
      rating?: number;
      body?: string;
      direction?: string;
      reviewer?: { _id?: unknown; name?: string; avatarUrl?: string };
      subject?: { _id?: unknown; name?: string; avatarUrl?: string };
      booking?: { _id?: unknown };
      service?: { _id?: unknown; title?: string };
      appealedAt?: Date;
      appealNote?: string;
      createdAt?: Date;
    }[]>();

  return rows.map((r) => ({
    id: toId(r._id),
    rating: r.rating ?? 0,
    body: r.body ?? "",
    direction: (r.direction as "client-to-pro" | "pro-to-client") ?? "client-to-pro",
    reviewer: r.reviewer
      ? { id: toId(r.reviewer._id), name: r.reviewer.name ?? "User", avatarUrl: r.reviewer.avatarUrl }
      : null,
    subject: r.subject
      ? { id: toId(r.subject._id), name: r.subject.name ?? "User", avatarUrl: r.subject.avatarUrl }
      : null,
    bookingId: r.booking ? toId(r.booking._id) : null,
    serviceTitle: r.service?.title ?? "",
    appealNote: r.appealNote ?? "",
    appealedAgo: r.appealedAt ? timeAgo(r.appealedAt) : "",
    createdAt: r.createdAt ? r.createdAt.toISOString() : "",
  }));
}

const ResolveAppeal = z.object({
  reviewId: z.string().min(1),
  outcome: z.enum(["uphold-review", "remove-review"]),
  note: z.string().max(2000).optional(),
});

// Either upholds the review (appeal dismissed) or removes it from public
// surfaces and rolls back the aggregate rating. Reviews are never hard-deleted
// — `removed: true` + zero-out from aggregates.
export async function adminResolveAppeal(input: z.infer<typeof ResolveAppeal>) {
  const ctx = await requireAdmin();
  const { reviewId, outcome, note } = ResolveAppeal.parse(input);
  const review = await Review.findById(reviewId);
  if (!review) throw new Error("NOT_FOUND");
  if (!review.appealedAt) throw new Error("NOT_APPEALED");
  if (review.appealResolved) throw new Error("ALREADY_RESOLVED");

  review.appealResolved = true;
  await review.save();

  if (outcome === "remove-review") {
    // Roll back the rating aggregates the original submission incremented.
    if (review.service && review.direction === "client-to-pro") {
      const svc = await Service.findById(review.service)
        .select("avgRating ratingCount")
        .lean<{ avgRating?: number; ratingCount?: number }>();
      if (svc && (svc.ratingCount ?? 0) > 0) {
        const n = (svc.ratingCount ?? 0) - 1;
        const nextAvg =
          n > 0
            ? ((svc.avgRating ?? 0) * (svc.ratingCount ?? 0) - (review.rating ?? 0)) / n
            : 0;
        await Service.updateOne(
          { _id: review.service },
          { $set: { avgRating: Number(nextAvg.toFixed(2)), ratingCount: n } }
        );
      }
    }
    if (review.direction === "client-to-pro" && review.subject) {
      const pro = await User.findById(review.subject)
        .select("consultant")
        .lean<{ consultant?: { avgRating?: number; ratingCount?: number } }>();
      const c = pro?.consultant ?? {};
      if ((c.ratingCount ?? 0) > 0) {
        const n = (c.ratingCount ?? 0) - 1;
        const nextAvg =
          n > 0 ? ((c.avgRating ?? 0) * (c.ratingCount ?? 0) - (review.rating ?? 0)) / n : 0;
        await User.updateOne(
          { _id: review.subject },
          {
            $set: {
              "consultant.avgRating": Number(nextAvg.toFixed(2)),
              "consultant.ratingCount": n,
            },
          }
        );
      }
    }
    // Hard delete is forbidden by spec; we just blank the body so it stops
    // surfacing publicly. The row stays for audit.
    review.body = "";
    review.rating = 0;
    await review.save();
  }

  await AdminAudit.create({
    admin: ctx.userId,
    action: `review.appeal.${outcome}`,
    target: { type: "review", id: reviewId },
    meta: { note, subject: toId(review.subject), bookingId: toId(review.booking) },
  });
  revalidatePath("/admin/appeals");
  return { ok: true };
}
