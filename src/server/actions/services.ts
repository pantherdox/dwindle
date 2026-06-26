"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Service, Availability, Booking } from "@/models/Service";
import { User } from "@/models/User";
import { requireAuth, toId } from "./_util";

// === Shared shapes ===

const PricingModel = z.enum(["fixed", "hourly", "retainer"]);

const ServiceInput = z.object({
  id: z.string().optional(),
  title: z.string().min(3).max(140),
  description: z.string().max(4000).optional(),
  pricingModel: PricingModel,
  price: z.number().positive().max(10_000_000),
  currency: z.enum(["INR", "USD"]).default("INR"),
  durationDays: z.number().int().min(0).max(365).optional(),
  category: z.string().max(60).optional(),
  deliverables: z.array(z.string().max(200)).max(20).optional(),
});

type ServiceLean = {
  _id: unknown;
  professional?: { _id?: unknown; name?: string; avatarUrl?: string; verified?: boolean; role?: string; consultant?: { specialization?: string[]; avgRating?: number; ratingCount?: number } } | unknown;
  title?: string;
  description?: string;
  pricingModel?: string;
  price?: number;
  currency?: string;
  durationDays?: number;
  deliverables?: string[];
  category?: string;
  status?: string;
  avgRating?: number;
  ratingCount?: number;
  bookingsCount?: number;
  createdAt?: Date;
  publishedAt?: Date;
};

function isPopulatedPro(
  v: unknown
): v is { _id?: unknown; name?: string; avatarUrl?: string; verified?: boolean; role?: string; consultant?: { specialization?: string[]; avgRating?: number; ratingCount?: number } } {
  return !!v && typeof v === "object" && "name" in (v as object);
}

function fmtPrice(n?: number, currency = "INR") {
  if (!n) return "—";
  const sym = currency === "USD" ? "$" : "₹";
  return `${sym}${n.toLocaleString("en-IN")}`;
}

function toCard(s: ServiceLean) {
  const pro = isPopulatedPro(s.professional) ? s.professional : undefined;
  return {
    id: toId(s._id),
    title: s.title ?? "Untitled service",
    description: s.description ?? "",
    pricingModel: (s.pricingModel as "fixed" | "hourly" | "retainer") ?? "fixed",
    price: s.price ?? 0,
    priceFormatted: fmtPrice(s.price, s.currency ?? "INR"),
    currency: s.currency ?? "INR",
    durationDays: s.durationDays ?? 0,
    deliverables: s.deliverables ?? [],
    category: s.category ?? "",
    status: (s.status as "draft" | "published" | "archived") ?? "draft",
    avgRating: s.avgRating ?? 0,
    ratingCount: s.ratingCount ?? 0,
    bookingsCount: s.bookingsCount ?? 0,
    professional: pro
      ? {
          id: toId(pro._id),
          name: pro.name ?? "Professional",
          avatarUrl: pro.avatarUrl,
          verified: !!pro.verified,
          role: pro.role,
          specialization: pro.consultant?.specialization ?? [],
        }
      : null,
  };
}

export type ServiceCardDTO = ReturnType<typeof toCard>;

// === Public read paths ===

const ListServices = z.object({
  q: z.string().optional(),
  category: z.string().optional(),
  role: z.enum(["lawyer", "ca", "any"]).optional(),
  pricingModel: PricingModel.optional(),
  priceMin: z.number().int().nonnegative().optional(),
  priceMax: z.number().int().positive().optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(40).optional(),
});

export async function listServices(input: z.infer<typeof ListServices> = {}) {
  await requireAuth();
  const { q, category, role, pricingModel, priceMin, priceMax, page = 1, limit = 18 } =
    ListServices.parse(input);

  const query: Record<string, unknown> = { status: "published" };
  if (category) query.category = category;
  if (pricingModel) query.pricingModel = pricingModel;
  if (priceMin !== undefined || priceMax !== undefined) {
    const range: Record<string, number> = {};
    if (priceMin !== undefined) range.$gte = priceMin;
    if (priceMax !== undefined) range.$lte = priceMax;
    query.price = range;
  }
  if (q) query.title = { $regex: q, $options: "i" };

  if (role && role !== "any") {
    const proIds = await User.find({ role }).select("_id").lean<{ _id: unknown }[]>();
    query.professional = { $in: proIds.map((p) => p._id) };
  }

  const total = await Service.countDocuments(query);
  const rows = await Service.find(query)
    .sort({ avgRating: -1, bookingsCount: -1, createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .populate({
      path: "professional",
      select: "name avatarUrl verified role consultant",
    })
    .lean<ServiceLean[]>();

  return {
    services: rows.map(toCard),
    total,
    page,
    limit,
  };
}

export async function getService(id: string) {
  await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const s = await Service.findById(id)
    .populate({ path: "professional", select: "name avatarUrl verified role consultant" })
    .lean<ServiceLean>();
  if (!s) return null;
  if (s.status !== "published") {
    const ctx = await requireAuth();
    const proId = isPopulatedPro(s.professional) ? toId(s.professional._id) : "";
    if (proId !== ctx.userId) return null;
  }
  return toCard(s);
}

// === Manage path (professional) ===

export async function listMyServices() {
  const ctx = await requireAuth();
  const rows = await Service.find({ professional: ctx.userId })
    .sort({ updatedAt: -1 })
    .populate({ path: "professional", select: "name avatarUrl verified role consultant" })
    .lean<ServiceLean[]>();
  return rows.map(toCard);
}

export async function upsertService(input: z.infer<typeof ServiceInput>) {
  const ctx = await requireAuth();
  const data = ServiceInput.parse(input);

  // 6 dependencies: only verified professionals can publish. Allow drafting
  // anyway so the professional has somewhere to work while their KYC clears.
  if (ctx.role !== "lawyer" && ctx.role !== "ca") {
    throw new Error("NOT_A_PROFESSIONAL");
  }

  const payload = {
    professional: ctx.userId,
    title: data.title,
    description: data.description,
    pricingModel: data.pricingModel,
    price: data.price,
    currency: data.currency,
    durationDays: data.durationDays ?? 0,
    deliverables: data.deliverables ?? [],
    category: data.category,
  };

  if (data.id) {
    const existing = await Service.findOne({ _id: data.id, professional: ctx.userId });
    if (!existing) throw new Error("NOT_FOUND");
    Object.assign(existing, payload);
    await existing.save();
    revalidatePath("/services/manage");
    revalidatePath(`/services/${toId(existing._id)}`);
    return { id: toId(existing._id) };
  }

  const created = await Service.create(payload);
  revalidatePath("/services/manage");
  return { id: toId(created._id) };
}

const SetStatus = z.object({
  id: z.string(),
  status: z.enum(["draft", "published", "archived"]),
});

export async function setServiceStatus(input: z.infer<typeof SetStatus>) {
  const ctx = await requireAuth();
  const { id, status } = SetStatus.parse(input);
  const svc = await Service.findOne({ _id: id, professional: ctx.userId });
  if (!svc) throw new Error("NOT_FOUND");

  if (status === "published") {
    const me = await User.findById(ctx.userId)
      .select("verification verified")
      .lean<{ verification?: { status?: string }; verified?: boolean }>();
    const ok = me?.verification?.status === "verified" || !!me?.verified;
    if (!ok) throw new Error("KYC_REQUIRED");
    svc.publishedAt = new Date();
  }
  svc.status = status;
  await svc.save();
  revalidatePath("/services/manage");
  revalidatePath(`/services/${id}`);
  return { ok: true };
}

export async function deleteService(id: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("INVALID_ID");
  const svc = await Service.findOne({ _id: id, professional: ctx.userId });
  if (!svc) throw new Error("NOT_FOUND");
  // Refuse if there are bookings tied to it — they keep the snapshot, but the
  // service card on /bookings/[id] depends on the row.
  const live = await Booking.exists({
    service: id,
    status: { $in: ["requested", "accepted", "in-progress", "delivered", "disputed"] },
  });
  if (live) throw new Error("HAS_ACTIVE_BOOKINGS");
  await svc.deleteOne();
  revalidatePath("/services/manage");
  return { ok: true };
}

// === Availability (Phase 6.2) ===

const AvailabilityRule = z.object({
  dayOfWeek: z.number().int().min(0).max(6),
  startMinute: z.number().int().min(0).max(1440),
  endMinute: z.number().int().min(0).max(1440),
});

const SaveAvailability = z.object({
  timezone: z.string().min(2).max(60).optional(),
  slotMinutes: z.number().int().min(15).max(240).optional(),
  rules: z.array(AvailabilityRule).max(50),
  blocked: z
    .array(
      z.object({
        date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        reason: z.string().max(200).optional(),
      })
    )
    .max(200)
    .optional(),
});

export async function getMyAvailability() {
  const ctx = await requireAuth();
  const row = await Availability.findOne({ professional: ctx.userId }).lean<{
    timezone?: string;
    slotMinutes?: number;
    rules?: { dayOfWeek?: number; startMinute?: number; endMinute?: number }[];
    blocked?: { date?: string; reason?: string }[];
    googleCalendarConnected?: boolean;
  }>();
  return {
    timezone: row?.timezone ?? "Asia/Kolkata",
    slotMinutes: row?.slotMinutes ?? 60,
    rules: (row?.rules ?? []).map((r) => ({
      dayOfWeek: r.dayOfWeek ?? 0,
      startMinute: r.startMinute ?? 540,
      endMinute: r.endMinute ?? 1080,
    })),
    blocked: (row?.blocked ?? []).map((b) => ({
      date: b.date ?? "",
      reason: b.reason ?? "",
    })),
    googleCalendarConnected: !!row?.googleCalendarConnected,
  };
}

export async function saveAvailability(input: z.infer<typeof SaveAvailability>) {
  const ctx = await requireAuth();
  if (ctx.role !== "lawyer" && ctx.role !== "ca") throw new Error("NOT_A_PROFESSIONAL");
  const data = SaveAvailability.parse(input);

  for (const r of data.rules) {
    if (r.endMinute <= r.startMinute) throw new Error("BAD_RULE_WINDOW");
  }

  await Availability.updateOne(
    { professional: ctx.userId },
    {
      $set: {
        professional: ctx.userId,
        timezone: data.timezone ?? "Asia/Kolkata",
        slotMinutes: data.slotMinutes ?? 60,
        rules: data.rules,
        blocked: data.blocked ?? [],
      },
    },
    { upsert: true }
  );
  revalidatePath("/services/manage");
  return { ok: true };
}

// === Public bookable slots for a professional (Phase 6.2 6.3) ===
//
// Returns the next 14 days of bookable hour-slots given the professional's
// rules + blocked dates + already-scheduled accepted bookings. All slots are
// returned as ISO timestamps in UTC; the client formats per browser tz.

export async function getBookableSlots(professionalId: string) {
  await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(professionalId)) return { slots: [] };
  const av = await Availability.findOne({ professional: professionalId }).lean<{
    rules?: { dayOfWeek?: number; startMinute?: number; endMinute?: number }[];
    blocked?: { date?: string }[];
    slotMinutes?: number;
    timezone?: string;
  }>();
  if (!av || !av.rules || av.rules.length === 0) return { slots: [] };

  const slotMin = av.slotMinutes ?? 60;
  const blocked = new Set((av.blocked ?? []).map((b) => b.date ?? ""));

  // We treat rule windows as UTC-ish for the MVP. Google Calendar busy
  // ranges (if connected) subtract on top.
  const now = new Date();
  const horizonStart = new Date(now.getTime());
  horizonStart.setMinutes(0, 0, 0);

  const taken = await Booking.find({
    professional: professionalId,
    status: { $in: ["accepted", "in-progress"] },
    scheduledFor: { $gte: now },
  })
    .select("scheduledFor")
    .lean<{ scheduledFor?: Date }[]>();
  const takenSet = new Set((taken ?? []).map((t) => (t.scheduledFor ?? new Date(0)).toISOString()));

  // Phase 6.2 — fold in Google Calendar busy ranges. Lazy import keeps the
  // bundle clean for users without it connected.
  const { getCalendarBusy } = await import("@/server/marketplace/google-calendar");
  const busy = await getCalendarBusy(professionalId).catch(() => []);

  const slots: string[] = [];
  for (let d = 0; d < 14; d++) {
    const day = new Date(horizonStart.getTime() + d * 24 * 60 * 60 * 1000);
    const yyyy = day.getUTCFullYear();
    const mm = `${day.getUTCMonth() + 1}`.padStart(2, "0");
    const dd = `${day.getUTCDate()}`.padStart(2, "0");
    const dateKey = `${yyyy}-${mm}-${dd}`;
    if (blocked.has(dateKey)) continue;
    const dow = day.getUTCDay();
    const rules = (av.rules ?? []).filter((r) => r.dayOfWeek === dow);
    for (const r of rules) {
      const start = r.startMinute ?? 0;
      const end = r.endMinute ?? 0;
      for (let m = start; m + slotMin <= end; m += slotMin) {
        const slot = new Date(day);
        slot.setUTCHours(0, 0, 0, 0);
        slot.setUTCMinutes(m);
        if (slot.getTime() < now.getTime()) continue;
        const iso = slot.toISOString();
        if (takenSet.has(iso)) continue;
        const slotStart = slot.getTime();
        const slotEnd = slotStart + slotMin * 60 * 1000;
        if (busy.some((b) => b.start < slotEnd && b.end > slotStart)) continue;
        slots.push(iso);
      }
    }
  }
  return { slots, slotMinutes: slotMin, timezone: av.timezone ?? "Asia/Kolkata" };
}

// === Google Calendar connect / disconnect (Phase 6.2) ===

export async function disconnectGoogleCalendar() {
  const ctx = await requireAuth();
  if (ctx.role !== "lawyer" && ctx.role !== "ca") throw new Error("NOT_A_PROFESSIONAL");
  await Availability.updateOne(
    { professional: ctx.userId },
    {
      $set: { googleCalendarConnected: false },
      $unset: { googleAccessToken: 1, googleRefreshToken: 1, googleCalendarId: 1 },
    }
  );
  revalidatePath("/services/manage");
  return { ok: true };
}
