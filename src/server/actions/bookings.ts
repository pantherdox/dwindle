"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Service, Booking, Review, Dispute, Invoice } from "@/models/Service";
import { Conversation } from "@/models/Conversation";
import { User } from "@/models/User";
import { requireAuth, requireAdmin, timeAgo, toId } from "./_util";
import { dispatchNotification } from "./notifications";

// Phase 6.3 — auto-cancel window. PRD says 48h. Local to this file: in a
// "use server" module everything exported must be an async function.
const ACCEPT_WINDOW_MS = 48 * 60 * 60 * 1000;
const DEFAULT_PLATFORM_FEE_BPS = 1000; // 10%; PRD §6.2 specifies 8–12%.

type BookingLean = {
  _id: unknown;
  service?: { _id?: unknown; title?: string; pricingModel?: string } | unknown;
  client?: { _id?: unknown; name?: string; avatarUrl?: string } | unknown;
  professional?: { _id?: unknown; name?: string; avatarUrl?: string; consultant?: { gstin?: string; billingAddress?: string } } | unknown;
  status?: string;
  scheduledFor?: Date;
  notes?: string;
  source?: string;
  priceAmount?: number;
  priceCurrency?: string;
  platformFeeBps?: number;
  escrowState?: string;
  autoCancelAt?: Date;
  acceptedAt?: Date;
  startedAt?: Date;
  deliveredAt?: Date;
  completedAt?: Date;
  cancelledAt?: Date;
  cancelReason?: string;
  conversation?: unknown;
  clientReview?: unknown;
  professionalReview?: unknown;
  createdAt?: Date;
  updatedAt?: Date;
};

type Mini = { _id?: unknown; name?: string; avatarUrl?: string };
function pickUser(v: unknown): Mini | undefined {
  return v && typeof v === "object" && "name" in (v as object) ? (v as Mini) : undefined;
}

function fmtPrice(n?: number, currency = "INR") {
  if (!n) return "—";
  const sym = currency === "USD" ? "$" : "₹";
  return `${sym}${n.toLocaleString("en-IN")}`;
}

function platformFeeAmount(b: { priceAmount?: number; platformFeeBps?: number }) {
  return Math.round(((b.priceAmount ?? 0) * (b.platformFeeBps ?? DEFAULT_PLATFORM_FEE_BPS)) / 10000);
}

function toBookingDTO(b: BookingLean) {
  const svc = b.service && typeof b.service === "object" && "title" in (b.service as object)
    ? (b.service as { _id?: unknown; title?: string; pricingModel?: string })
    : undefined;
  const client = pickUser(b.client);
  const pro = pickUser(b.professional);
  const fee = platformFeeAmount({ priceAmount: b.priceAmount, platformFeeBps: b.platformFeeBps });
  const payout = (b.priceAmount ?? 0) - fee;
  return {
    id: toId(b._id),
    service: svc
      ? {
          id: toId(svc._id),
          title: svc.title ?? "Service",
          pricingModel: svc.pricingModel,
        }
      : null,
    client: client
      ? { id: toId(client._id), name: client.name ?? "Client", avatarUrl: client.avatarUrl }
      : null,
    professional: pro
      ? { id: toId(pro._id), name: pro.name ?? "Professional", avatarUrl: pro.avatarUrl }
      : null,
    status: (b.status as
      | "requested"
      | "accepted"
      | "in-progress"
      | "delivered"
      | "completed"
      | "cancelled"
      | "disputed") ?? "requested",
    scheduledFor: b.scheduledFor ? b.scheduledFor.toISOString() : null,
    scheduledForRelative: b.scheduledFor ? timeAgo(b.scheduledFor) : "",
    notes: b.notes ?? "",
    source: (b.source as "service" | "proposal") ?? "service",
    priceAmount: b.priceAmount ?? 0,
    priceFormatted: fmtPrice(b.priceAmount, b.priceCurrency ?? "INR"),
    currency: b.priceCurrency ?? "INR",
    platformFee: fee,
    platformFeeFormatted: fmtPrice(fee, b.priceCurrency ?? "INR"),
    payout,
    payoutFormatted: fmtPrice(payout, b.priceCurrency ?? "INR"),
    escrowState: (b.escrowState as
      | "unfunded"
      | "held"
      | "released"
      | "refunded"
      | "partial-refunded") ?? "unfunded",
    autoCancelAt: b.autoCancelAt ? b.autoCancelAt.toISOString() : null,
    acceptedAt: b.acceptedAt ? b.acceptedAt.toISOString() : null,
    startedAt: b.startedAt ? b.startedAt.toISOString() : null,
    deliveredAt: b.deliveredAt ? b.deliveredAt.toISOString() : null,
    completedAt: b.completedAt ? b.completedAt.toISOString() : null,
    cancelledAt: b.cancelledAt ? b.cancelledAt.toISOString() : null,
    cancelReason: b.cancelReason ?? "",
    conversationId: b.conversation ? toId(b.conversation) : null,
    clientReviewId: b.clientReview ? toId(b.clientReview) : null,
    professionalReviewId: b.professionalReview ? toId(b.professionalReview) : null,
    createdAt: b.createdAt ? b.createdAt.toISOString() : "",
    updatedAt: b.updatedAt ? b.updatedAt.toISOString() : "",
  };
}

export type BookingDTO = ReturnType<typeof toBookingDTO>;

// === Booking creation (Phase 6.3) ===

const CreateBooking = z.object({
  serviceId: z.string().min(1),
  scheduledFor: z.string().datetime().optional(),
  notes: z.string().max(2000).optional(),
});

async function ensureBookingConversation(
  bookingId: string,
  clientId: string,
  professionalId: string
) {
  // 6.6: every booking auto-creates a group conversation. The booking ID
  // pinned in the title makes it discoverable from the messages list. Marking
  // `kind: "booking"` is what lets the UI badge it as a private-files thread
  // and lets admins later add themselves as Dwindle support.
  const c = await Conversation.create({
    participants: [clientId, professionalId],
    isGroup: true,
    title: `Booking ${bookingId.slice(-6).toUpperCase()}`,
    requestPending: false,
    kind: "booking",
    booking: bookingId,
  });
  return toId(c._id);
}

export async function createBooking(input: z.infer<typeof CreateBooking>) {
  const ctx = await requireAuth();
  const { serviceId, scheduledFor, notes } = CreateBooking.parse(input);
  if (!mongoose.Types.ObjectId.isValid(serviceId)) throw new Error("INVALID_ID");

  const svc = await Service.findOne({ _id: serviceId, status: "published" }).lean<{
    _id: unknown;
    professional?: unknown;
    price?: number;
    currency?: string;
    title?: string;
  }>();
  if (!svc) throw new Error("SERVICE_NOT_AVAILABLE");
  const proId = toId(svc.professional);
  if (proId === ctx.userId) throw new Error("CANNOT_BOOK_OWN_SERVICE");

  const booking = await Booking.create({
    service: svc._id,
    client: ctx.userId,
    professional: proId,
    status: "requested",
    scheduledFor: scheduledFor ? new Date(scheduledFor) : undefined,
    notes,
    source: "service",
    priceAmount: svc.price ?? 0,
    priceCurrency: svc.currency ?? "INR",
    platformFeeBps: DEFAULT_PLATFORM_FEE_BPS,
    escrowState: "unfunded", // Phase 7 wires Stripe to flip this to "held".
    autoCancelAt: new Date(Date.now() + ACCEPT_WINDOW_MS),
  });

  // Auto-create the booking conversation so the founder and professional can
  // talk before the booking is accepted (e.g. to clarify scope).
  const convId = await ensureBookingConversation(toId(booking._id), ctx.userId, proId);
  booking.conversation = new mongoose.Types.ObjectId(convId);
  await booking.save();

  const me = await User.findById(ctx.userId).select("name").lean<{ name?: string }>();
  await dispatchNotification({
    userId: proId,
    type: "bookingRequested",
    payload: {
      title: `New booking request from ${me?.name ?? "a founder"}`,
      body: svc.title ?? "Tap to review and accept within 48 hours.",
      url: `/bookings/${toId(booking._id)}`,
      actorId: ctx.userId,
      meta: { bookingId: toId(booking._id) },
    },
    pushPayload: {
      title: "New booking request",
      body: svc.title ?? "Accept within 48 hours.",
      url: `/bookings/${toId(booking._id)}`,
      tag: `booking-${toId(booking._id)}`,
    },
  });

  revalidatePath("/bookings");
  return { id: toId(booking._id), conversationId: convId };
}

// === Booking list ===

const ListBookings = z.object({
  role: z.enum(["client", "professional"]).optional(),
  status: z
    .enum([
      "requested",
      "accepted",
      "in-progress",
      "delivered",
      "completed",
      "cancelled",
      "disputed",
    ])
    .optional(),
});

export async function listMyBookings(input: z.infer<typeof ListBookings> = {}) {
  const ctx = await requireAuth();
  const { role, status } = ListBookings.parse(input);

  const query: Record<string, unknown> = {};
  if (role === "client") query.client = ctx.userId;
  else if (role === "professional") query.professional = ctx.userId;
  else query.$or = [{ client: ctx.userId }, { professional: ctx.userId }];
  if (status) query.status = status;

  const rows = await Booking.find(query)
    .sort({ updatedAt: -1 })
    .populate({ path: "service", select: "title pricingModel" })
    .populate({ path: "client", select: "name avatarUrl" })
    .populate({ path: "professional", select: "name avatarUrl" })
    .lean<BookingLean[]>();

  return rows.map(toBookingDTO);
}

export async function getBooking(id: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const b = await Booking.findById(id)
    .populate({ path: "service", select: "title pricingModel" })
    .populate({ path: "client", select: "name avatarUrl" })
    .populate({ path: "professional", select: "name avatarUrl consultant" })
    .lean<BookingLean>();
  if (!b) return null;
  const clientId = toId((b.client as Mini)?._id);
  const proId = toId((b.professional as Mini)?._id);
  if (clientId !== ctx.userId && proId !== ctx.userId && ctx.role !== "admin") return null;

  const dispute = await Dispute.findOne({ booking: id }).lean<{
    _id?: unknown;
    raisedBy?: unknown;
    raisedRole?: string;
    reason?: string;
    evidenceUrls?: string[];
    status?: string;
    resolution?: string;
    resolutionNote?: string;
    refundAmount?: number;
    resolvedAt?: Date;
    createdAt?: Date;
  }>();

  const reviews = await Review.find({ booking: id }).lean<{
    _id?: unknown;
    direction?: string;
    rating?: number;
    body?: string;
    reviewer?: unknown;
    subject?: unknown;
    createdAt?: Date;
  }[]>();

  const invoice = await Invoice.findOne({ booking: id }).lean<{
    _id?: unknown;
    invoiceNumber?: string;
    total?: number;
    gstAmount?: number;
    subtotal?: number;
    platformFee?: number;
    pdfUrl?: string;
    issuedAt?: Date;
  }>();

  return {
    booking: toBookingDTO(b),
    dispute: dispute
      ? {
          id: toId(dispute._id),
          raisedById: toId(dispute.raisedBy),
          raisedRole: (dispute.raisedRole as "client" | "professional") ?? "client",
          reason: dispute.reason ?? "",
          evidenceUrls: dispute.evidenceUrls ?? [],
          status: (dispute.status as "open" | "investigating" | "resolved") ?? "open",
          resolution: (dispute.resolution as
            | "full-refund"
            | "partial-refund"
            | "release-to-professional"
            | undefined) ?? undefined,
          resolutionNote: dispute.resolutionNote ?? "",
          refundAmount: dispute.refundAmount ?? 0,
          createdAt: dispute.createdAt ? dispute.createdAt.toISOString() : "",
          resolvedAt: dispute.resolvedAt ? dispute.resolvedAt.toISOString() : "",
        }
      : null,
    reviews: reviews.map((r) => ({
      id: toId(r._id),
      direction: (r.direction as "client-to-pro" | "pro-to-client") ?? "client-to-pro",
      rating: r.rating ?? 0,
      body: r.body ?? "",
      reviewerId: toId(r.reviewer),
      subjectId: toId(r.subject),
      createdAt: r.createdAt ? r.createdAt.toISOString() : "",
    })),
    invoice: invoice
      ? {
          id: toId(invoice._id),
          invoiceNumber: invoice.invoiceNumber ?? "",
          total: invoice.total ?? 0,
          subtotal: invoice.subtotal ?? 0,
          platformFee: invoice.platformFee ?? 0,
          gstAmount: invoice.gstAmount ?? 0,
          pdfUrl: invoice.pdfUrl ?? "",
          issuedAt: invoice.issuedAt ? invoice.issuedAt.toISOString() : "",
        }
      : null,
    viewerRole: (clientId === ctx.userId
      ? "client"
      : proId === ctx.userId
      ? "professional"
      : "admin") as "client" | "professional" | "admin",
  };
}

// === State machine transitions (Phase 6.3) ===

async function loadOwnBooking(id: string, ctx: { userId: string; role?: string }) {
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("INVALID_ID");
  const b = await Booking.findById(id);
  if (!b) throw new Error("NOT_FOUND");
  const isClient = toId(b.client) === ctx.userId;
  const isPro = toId(b.professional) === ctx.userId;
  if (!isClient && !isPro) throw new Error("FORBIDDEN");
  return { booking: b, isClient, isPro };
}

export async function acceptBooking(id: string) {
  const ctx = await requireAuth();
  const { booking, isPro } = await loadOwnBooking(id, ctx);
  if (!isPro) throw new Error("ONLY_PROFESSIONAL");
  if (booking.status !== "requested") throw new Error("BAD_STATE");
  booking.status = "accepted";
  booking.acceptedAt = new Date();
  booking.autoCancelAt = undefined; // accept window closed
  await booking.save();

  await dispatchNotification({
    userId: toId(booking.client),
    type: "bookingAccepted",
    payload: {
      title: "Your booking was accepted",
      body: "The professional will start work shortly.",
      url: `/bookings/${id}`,
      actorId: ctx.userId,
      meta: { bookingId: id },
    },
  });
  revalidatePath(`/bookings/${id}`);
  revalidatePath("/bookings");
  return { ok: true };
}

const Cancel = z.object({ id: z.string(), reason: z.string().max(500).optional() });

export async function cancelBooking(input: z.infer<typeof Cancel>) {
  const ctx = await requireAuth();
  const { id, reason } = Cancel.parse(input);
  const { booking, isClient, isPro } = await loadOwnBooking(id, ctx);
  // Acceptance criterion 6: cancellation policy is enforced server-side. The
  // founder can only walk away before delivery; the professional can decline
  // pre-acceptance or back out before starting.
  if (!["requested", "accepted"].includes(booking.status)) {
    throw new Error("BAD_STATE");
  }
  booking.status = "cancelled";
  booking.cancelledAt = new Date();
  if (reason) booking.cancelReason = reason;
  await booking.save();

  // Phase 7.4 — refund any held escrow synchronously. If the provider call
  // fails we still leave the booking cancelled; admins can replay.
  if (booking.escrowState === "held") {
    try {
      const { refundBookingEscrow } = await import("@/server/actions/escrow");
      await refundBookingEscrow(toId(booking._id));
    } catch (err) {
      console.error("[bookings] escrow refund failed", err);
    }
  }

  const otherParty = isClient ? toId(booking.professional) : toId(booking.client);
  await dispatchNotification({
    userId: otherParty,
    type: "bookingCancelled",
    payload: {
      title: "Booking cancelled",
      body: reason ?? `Cancelled by the ${isClient ? "founder" : "professional"}.`,
      url: `/bookings/${id}`,
      actorId: ctx.userId,
      meta: { bookingId: id },
    },
  });
  void isPro;
  revalidatePath(`/bookings/${id}`);
  revalidatePath("/bookings");
  return { ok: true };
}

export async function startBooking(id: string) {
  const ctx = await requireAuth();
  const { booking, isPro } = await loadOwnBooking(id, ctx);
  if (!isPro) throw new Error("ONLY_PROFESSIONAL");
  if (booking.status !== "accepted") throw new Error("BAD_STATE");
  // Phase 7.4 — the pro can't start work until the founder has funded the
  // booking. We don't auto-cancel: founders may delay funding intentionally,
  // and `autoCancelAt` covers the never-funded case at the cron level.
  if (booking.escrowState !== "held") throw new Error("ESCROW_NOT_FUNDED");
  booking.status = "in-progress";
  booking.startedAt = new Date();
  await booking.save();
  revalidatePath(`/bookings/${id}`);
  return { ok: true };
}

export async function markDelivered(id: string) {
  const ctx = await requireAuth();
  const { booking, isPro } = await loadOwnBooking(id, ctx);
  if (!isPro) throw new Error("ONLY_PROFESSIONAL");
  if (!["accepted", "in-progress"].includes(booking.status)) throw new Error("BAD_STATE");
  booking.status = "delivered";
  booking.deliveredAt = new Date();
  await booking.save();
  await dispatchNotification({
    userId: toId(booking.client),
    type: "bookingDelivered",
    payload: {
      title: "Your booking was marked delivered",
      body: "Review the work and release funds, or open a dispute if something is off.",
      url: `/bookings/${id}`,
      actorId: ctx.userId,
      meta: { bookingId: id },
    },
  });
  revalidatePath(`/bookings/${id}`);
  return { ok: true };
}

// Generates a fresh, monotonically-sortable invoice number scoped per
// financial year (DWN/FY26-27/00042). Mongoose unique index will reject
// collisions; the loop retries with the next ordinal.
async function nextInvoiceNumber() {
  const now = new Date();
  const fyStart = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  const yearTag = `${`${fyStart}`.slice(2)}-${`${fyStart + 1}`.slice(2)}`;
  const count = await Invoice.countDocuments({
    invoiceNumber: { $regex: `^DWN/FY${yearTag}/` },
  });
  return `DWN/FY${yearTag}/${`${count + 1}`.padStart(5, "0")}`;
}

// Phase 6.8 — render the PDF and email it as an attachment to both parties.
// Runs after the Invoice row is persisted; failures are logged but never block
// the booking completion flow.
async function emailInvoiceToParties(invoiceId: string) {
  const { Invoice: InvoiceModel } = await import("@/models/Service");
  const { renderInvoicePDF } = await import("@/server/marketplace/invoice-pdf");
  const { sendEmail } = await import("@/server/email/send");
  const inv = await InvoiceModel.findById(invoiceId)
    .populate({ path: "client", select: "name email" })
    .populate({ path: "professional", select: "name email consultant" })
    .lean<{
      _id: unknown;
      invoiceNumber?: string;
      client?: { name?: string; email?: string };
      professional?: { name?: string; email?: string; consultant?: { gstin?: string; billingAddress?: string } };
      issuedAt?: Date;
      currency?: string;
      subtotal?: number;
      platformFee?: number;
      gstRate?: number;
      gstAmount?: number;
      total?: number;
      professionalGSTIN?: string;
      professionalName?: string;
      professionalAddress?: string;
      clientName?: string;
      lines?: { description?: string; amount?: number; sacCode?: string }[];
    }>();
  if (!inv) return;
  const bytes = await renderInvoicePDF({
    invoiceNumber: inv.invoiceNumber ?? "—",
    issuedAt: inv.issuedAt ?? new Date(),
    currency: inv.currency ?? "INR",
    subtotal: inv.subtotal ?? 0,
    platformFee: inv.platformFee ?? 0,
    gstRate: inv.gstRate ?? 18,
    gstAmount: inv.gstAmount ?? 0,
    total: inv.total ?? 0,
    professionalName: inv.professionalName ?? inv.professional?.name ?? "Professional",
    professionalGSTIN: inv.professionalGSTIN ?? "",
    professionalAddress: inv.professionalAddress ?? "",
    clientName: inv.clientName ?? inv.client?.name ?? "Client",
    lines: (inv.lines ?? []).map((l) => ({
      description: l.description ?? "Service",
      amount: l.amount ?? 0,
      sacCode: l.sacCode ?? "",
    })),
  });
  const pdfBuffer = Buffer.from(bytes);
  const filename = `${inv.invoiceNumber ?? "invoice"}.pdf`;
  const sym = inv.currency === "USD" ? "$" : "₹";
  const html = `<div style="font-family:Inter,sans-serif;color:#111">
    <h2 style="margin:0 0 8px">Invoice ${inv.invoiceNumber ?? ""}</h2>
    <p style="margin:0 0 12px;color:#444">Total: ${sym}${(inv.total ?? 0).toLocaleString("en-IN")}</p>
    <p style="margin:0;color:#666;font-size:12px">The signed PDF is attached. You can also download it from the booking page.</p>
  </div>`;
  const recipients = [inv.client?.email, inv.professional?.email].filter(
    (e): e is string => !!e
  );
  await Promise.all(
    recipients.map((to) =>
      sendEmail({
        to,
        subject: `Invoice ${inv.invoiceNumber ?? ""} — Dwindle`,
        html,
        attachments: [{ filename, content: pdfBuffer }],
      })
    )
  );
  await InvoiceModel.updateOne({ _id: invoiceId }, { $set: { emailedAt: new Date() } });
}

async function issueInvoiceFor(bookingId: string) {
  const b = await Booking.findById(bookingId).populate({
    path: "professional",
    select: "name email consultant",
  }).populate({ path: "client", select: "name email" }).lean<BookingLean & {
    professional?: { name?: string; email?: string; consultant?: { gstin?: string; billingAddress?: string } };
    client?: { name?: string; email?: string };
  }>();
  if (!b) throw new Error("NOT_FOUND");
  const existing = await Invoice.findOne({ booking: bookingId }).lean<{ _id?: unknown }>();
  if (existing) return toId(existing._id);

  const subtotal = b.priceAmount ?? 0;
  const fee = platformFeeAmount({ priceAmount: subtotal, platformFeeBps: b.platformFeeBps });
  const taxable = Math.max(0, subtotal - fee);
  const gstRate = 18;
  const gstAmount = Math.round((taxable * gstRate) / 100);

  let number = await nextInvoiceNumber();
  // Retry on collision once — high concurrency would need a counter doc, but
  // for marketplace volume this is fine.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const inv = await Invoice.create({
        invoiceNumber: number,
        booking: bookingId,
        professional: toId(b.professional),
        client: toId(b.client),
        currency: b.priceCurrency ?? "INR",
        subtotal,
        platformFee: fee,
        gstRate,
        gstAmount,
        total: taxable + gstAmount,
        professionalGSTIN: (b.professional as { consultant?: { gstin?: string } })?.consultant?.gstin,
        professionalName: (b.professional as { name?: string })?.name,
        professionalAddress: (b.professional as { consultant?: { billingAddress?: string } })?.consultant
          ?.billingAddress,
        clientName: (b.client as { name?: string })?.name,
        lines: [
          {
            description: "Professional service",
            amount: taxable,
            sacCode: "998311",
          },
        ],
      });
      return toId(inv._id);
    } catch (e) {
      if ((e as { code?: number }).code === 11000) {
        number = await nextInvoiceNumber();
        continue;
      }
      throw e;
    }
  }
  throw new Error("INVOICE_NUMBER_COLLISION");
}

export async function completeBooking(id: string) {
  const ctx = await requireAuth();
  const { booking, isClient } = await loadOwnBooking(id, ctx);
  if (!isClient) throw new Error("ONLY_CLIENT");
  if (booking.status !== "delivered") throw new Error("BAD_STATE");
  booking.status = "completed";
  booking.completedAt = new Date();
  await booking.save();

  // Phase 7.4 — release escrow on completion. The escrow release helper does
  // the provider transfer and flips `escrowState` to "released". Failures
  // here do NOT roll back completion; an operator can retry via admin.
  if (booking.escrowState === "held") {
    try {
      const { releaseBookingEscrow } = await import("@/server/actions/escrow");
      await releaseBookingEscrow(toId(booking._id));
    } catch (err) {
      console.error("[bookings] escrow release failed", err);
    }
  }

  // Bump aggregates so the service card surfaces accurate counts.
  if (booking.service) {
    await Service.updateOne({ _id: booking.service }, { $inc: { bookingsCount: 1 } });
  }
  await User.updateOne(
    { _id: booking.professional },
    { $inc: { "consultant.completedBookings": 1 } }
  );

  // Phase 6.8: auto-generate the GST invoice and email the PDF to both
  // parties. Failures are logged but do not block completion.
  let invoiceId: string | null = null;
  try {
    invoiceId = await issueInvoiceFor(toId(booking._id));
    if (invoiceId) await emailInvoiceToParties(invoiceId);
  } catch (err) {
    console.error("[bookings] invoice generation/email failed", err);
  }

  await dispatchNotification({
    userId: toId(booking.professional),
    type: "bookingCompleted",
    payload: {
      title: "Booking completed — funds released",
      body: "Your payout is on the way.",
      url: `/bookings/${id}`,
      actorId: ctx.userId,
      meta: { bookingId: id, invoiceId },
    },
  });
  if (invoiceId) {
    await dispatchNotification({
      userId: toId(booking.client),
      type: "invoiceIssued",
      payload: {
        title: "Your GST invoice is ready",
        body: "Download it from the booking page.",
        url: `/bookings/${id}`,
        actorId: ctx.userId,
        meta: { bookingId: id, invoiceId },
      },
    });
  }

  revalidatePath(`/bookings/${id}`);
  revalidatePath("/bookings");
  return { ok: true, invoiceId };
}

// === Auto-cancel cron (Phase 6.3) ===
//
// Admin lever; the actual cron entry point is the API route which validates
// the CRON_SECRET header before calling the shared helper.
export async function autoCancelExpiredBookings() {
  await requireAdmin();
  const { runBookingAutoCancel } = await import("@/server/marketplace/auto-cancel");
  return runBookingAutoCancel();
}

// === Dwindle support join (Phase 6.6) ===
//
// Admin adds themselves to a booking's group conversation so they can mediate
// without leaving the chat. Idempotent; safe to call repeatedly.
export async function joinBookingConversationAsSupport(bookingId: string) {
  const ctx = await requireAdmin();
  if (!mongoose.Types.ObjectId.isValid(bookingId)) throw new Error("INVALID_ID");
  const b = await Booking.findById(bookingId).lean<{ conversation?: unknown }>();
  if (!b || !b.conversation) throw new Error("NOT_FOUND");
  const convId = toId(b.conversation);
  await Conversation.updateOne(
    { _id: convId },
    { $addToSet: { participants: ctx.userId } }
  );
  revalidatePath(`/bookings/${bookingId}`);
  revalidatePath("/admin/disputes");
  return { conversationId: convId };
}
