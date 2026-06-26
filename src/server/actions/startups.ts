"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { Startup } from "@/models/Startup";
import { Interest } from "@/models/Interest";
import { Save } from "@/models/Save";
import { StartupView } from "@/models/StartupView";
import { User } from "@/models/User";
import { requireAuth, timeAgo, toId } from "./_util";

export type StartupCardDTO = {
  id: string;
  name: string;
  tagline: string;
  sector: string;
  stage: string;
  geography: string;
  raising: string;
  verified: boolean;
  watching: number;
  // Phase 7.5 — true while a Promotion is currently active. The Explore
  // ranker uses this to float promoted listings to the top + render the
  // "Sponsored" badge in the UI.
  promoted: boolean;
};

type StartupLean = {
  _id: unknown;
  name?: string;
  tagline?: string;
  description?: string;
  sector?: string;
  stage?: string;
  geography?: string;
  askAmount?: number;
  valuationCap?: number;
  roundType?: string;
  teamSize?: number;
  foundedYear?: number;
  verified?: boolean;
  visibility?: string;
  problem?: string;
  solution?: string;
  traction?: string[];
  highlights?: { title?: string; description?: string }[];
  interestedCount?: number;
  savesCount?: number;
  views?: number;
  pitchDeckUrl?: string;
  owner?: unknown;
  founders?: { _id?: unknown; name?: string; avatarUrl?: string; founder?: { headline?: string } }[];
  createdAt?: Date;
};

function fmtMoney(n?: number) {
  if (!n) return "—";
  if (n >= 10_000_000) return `₹${(n / 10_000_000).toFixed(1)}Cr`;
  if (n >= 100_000) return `₹${(n / 100_000).toFixed(0)}L`;
  if (n >= 1_000) return `₹${(n / 1_000).toFixed(0)}K`;
  return `₹${n}`;
}

function toCard(s: StartupLean, promoted = false): StartupCardDTO {
  return {
    promoted,
    id: toId(s._id),
    name: s.name ?? "Untitled",
    tagline: s.tagline ?? "",
    sector: s.sector ?? "—",
    stage: s.stage ?? "—",
    geography: s.geography ?? "—",
    raising: fmtMoney(s.askAmount),
    verified: !!s.verified,
    watching: s.interestedCount ?? 0,
  };
}

const ListStartups = z.object({
  sector: z.string().optional(),
  stage: z.string().optional(),
  geography: z.string().optional(),
  q: z.string().optional(),
  verifiedOnly: z.boolean().optional(),
  raisingOnly: z.boolean().optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(40).optional(),
});

export async function listStartups(input: z.infer<typeof ListStartups>) {
  const ctx = await requireAuth();
  const {
    sector,
    stage,
    geography,
    q,
    verifiedOnly,
    raisingOnly,
    page = 1,
    limit = 18,
  } = ListStartups.parse(input);

  // Phase 10.1/10.4 — same visibility rules as global search: investors and
  // admins also see investor-only listings; everyone else gets public-only.
  const { startupVisibilityFilter } = await import("@/server/search/visibility");
  const query: Record<string, unknown> = { ...startupVisibilityFilter(ctx.role) };
  if (sector) query.sector = sector;
  if (stage) query.stage = stage;
  if (geography) query.geography = geography;
  if (verifiedOnly) query.verified = true;
  if (raisingOnly) query.askAmount = { $gt: 0 };
  if (q) query.$text = { $search: q };

  const total = await Startup.countDocuments(query);
  const rows = await Startup.find(query)
    .sort(q ? { score: { $meta: "textScore" } } : { createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean<StartupLean[]>();

  // Phase 7.5 — float promoted startups to the top of the result page. Read
  // the live promotion set once and reorder; we keep the original sort
  // within each group so a sponsored listing doesn't get a permanent edge
  // beyond its window.
  const { activePromotedStartupIds } = await import("./promotions");
  const promotedIds = await activePromotedStartupIds();
  const promoted: StartupLean[] = [];
  const regular: StartupLean[] = [];
  for (const r of rows) {
    if (promotedIds.has(toId(r._id))) promoted.push(r);
    else regular.push(r);
  }
  const startups = [
    ...promoted.map((s) => toCard(s, true)),
    ...regular.map((s) => toCard(s, false)),
  ];
  return { startups, total, page, limit };
}

export async function getStartup(id: string) {
  await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(id)) return null;
  const s = await Startup.findById(id)
    .populate({ path: "founders", select: "name avatarUrl founder" })
    .lean<StartupLean>();
  if (!s) return null;

  return {
    id: toId(s._id),
    name: s.name ?? "Untitled",
    tagline: s.tagline ?? "",
    sector: s.sector ?? "—",
    stage: s.stage ?? "—",
    geography: s.geography ?? "—",
    raising: fmtMoney(s.askAmount),
    valuationCap: s.valuationCap ? fmtMoney(s.valuationCap) + " Cap" : "—",
    teamSize: s.teamSize ?? 0,
    founded: s.foundedYear ?? 0,
    verified: !!s.verified,
    problem: s.problem ?? "",
    solution: s.solution ?? "",
    traction: s.traction ?? [],
    highlights: (s.highlights ?? []).map((h) => ({
      title: h.title ?? "",
      description: h.description ?? "",
    })),
    pitchDeckUrl: s.pitchDeckUrl,
    deckRestricted: !s.pitchDeckUrl,
    interestedCount: s.interestedCount ?? 0,
    views: s.views ?? 0,
    founders: (s.founders ?? []).map((f) => ({
      id: toId(f._id),
      name: f.name ?? "Founder",
      role: f.founder?.headline ?? "Founder",
      avatarUrl: f.avatarUrl,
    })),
  };
}

export async function getStartupActivity(startupId: string) {
  await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(startupId)) return { watching: 0, recent: [] };
  const recent = await Interest.find({ startup: startupId })
    .sort({ updatedAt: -1 })
    .limit(3)
    .populate({ path: "investor", select: "name investor" })
    .lean<{
      _id: unknown;
      investor?: { name?: string; investor?: { firm?: string } };
      status?: string;
      updatedAt?: Date;
    }[]>();
  const watching = await Interest.countDocuments({ startup: startupId });
  return {
    watching,
    recent: recent.map((r) => ({
      name: `${r.investor?.investor?.firm || r.investor?.name || "Investor"} ${
        r.status === "interested" ? "expressed interest" : "updated status"
      }`,
      ago: r.updatedAt ? timeAgo(r.updatedAt) : "",
    })),
  };
}

export async function expressInterest(startupId: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(startupId)) throw new Error("INVALID_ID");
  // Phase 4 acceptance: investors must complete KYC before they can express
  // interest. We surface a `KYC_REQUIRED` error code that the client renders
  // as a CTA — not a 403 — so the friction is in front of the verification
  // flow rather than a hard wall.
  if (ctx.role === "investor") {
    const me = await User.findById(ctx.userId)
      .select("verification verified")
      .lean<{ verification?: { status?: string }; verified?: boolean }>();
    const ok = me?.verification?.status === "verified" || !!me?.verified;
    if (!ok) throw new Error("KYC_REQUIRED");
  }
  const existing = await Interest.findOne({ investor: ctx.userId, startup: startupId });
  if (existing) return { id: toId(existing._id), status: existing.status };
  const i = await Interest.create({
    investor: ctx.userId,
    startup: startupId,
    status: "interested",
  });
  await Startup.updateOne({ _id: startupId }, { $inc: { interestedCount: 1 } });
  return { id: toId(i._id), status: i.status };
}

export async function saveStartup(startupId: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(startupId)) throw new Error("INVALID_ID");
  const exists = await Save.findOne({ user: ctx.userId, startup: startupId });
  if (exists) {
    await exists.deleteOne();
    await Startup.updateOne({ _id: startupId }, { $inc: { savesCount: -1 } });
    return { saved: false };
  }
  await Save.create({ user: ctx.userId, startup: startupId });
  await Startup.updateOne({ _id: startupId }, { $inc: { savesCount: 1 } });
  return { saved: true };
}

export async function incrementStartupView(startupId: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(startupId)) return { counted: false };
  const cutoff = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await StartupView.findOne({
    startup: startupId,
    user: ctx.userId,
    viewedAt: { $gte: cutoff },
  }).lean();
  if (recent) return { counted: false };
  await StartupView.create({ startup: startupId, user: ctx.userId });
  await Startup.updateOne({ _id: startupId }, { $inc: { views: 1 } });
  // Phase 10.5 implicit signal — startup view contributes to sector
  // affinity. The signal is keyed by the startup id; the ranker
  // resolves sector at read time so we don't store stale category data.
  const { recordSignal } = await import("@/server/search/signals");
  void recordSignal({ userId: ctx.userId, kind: "startup.view", target: startupId });
  return { counted: true };
}

const ListPros = z.object({
  role: z.enum(["lawyer", "ca"]),
  specialization: z.string().optional(),
  q: z.string().optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(40).optional(),
});

export async function listProfessionals(input: z.infer<typeof ListPros>) {
  await requireAuth();
  const { role, specialization, q, page = 1, limit = 18 } = ListPros.parse(input);
  const query: Record<string, unknown> = { role };
  if (specialization) query["consultant.specialization"] = specialization;
  if (q) query.name = { $regex: q, $options: "i" };

  const total = await User.countDocuments(query);
  const rows = await User.find(query)
    .sort({ verified: -1, createdAt: -1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean<{
      _id: unknown;
      name?: string;
      avatarUrl?: string;
      verified?: boolean;
      consultant?: {
        specialization?: string[];
        bio?: string;
        location?: string;
        pricingFrom?: number;
        yearsExperience?: number;
        barRegistration?: string;
        icaiNumber?: string;
        avgRating?: number;
        ratingCount?: number;
        completedBookings?: number;
      };
    }[]>();
  return {
    professionals: rows.map((u) => ({
      id: toId(u._id),
      name: u.name ?? "Professional",
      role,
      title: role === "lawyer" ? "Corporate Lawyer" : "Chartered Accountant",
      specialization: u.consultant?.specialization ?? [],
      pricingFrom: u.consultant?.pricingFrom ? `₹${u.consultant.pricingFrom.toLocaleString()}` : "—",
      // Phase 6.5: real aggregate rating sourced from completed bookings.
      // `New` (0 count) is displayed as a fresh badge in the UI.
      rating: u.consultant?.avgRating ?? 0,
      ratingCount: u.consultant?.ratingCount ?? 0,
      completedBookings: u.consultant?.completedBookings ?? 0,
      verified: !!u.verified,
      bio: u.consultant?.bio ?? "",
      registration:
        role === "lawyer"
          ? { label: "Bar Reg", value: u.consultant?.barRegistration ?? "—" }
          : { label: "ICAI", value: u.consultant?.icaiNumber ?? "—" },
      avatarUrl: u.avatarUrl,
    })),
    total,
    page,
    limit,
  };
}
