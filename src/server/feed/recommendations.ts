// Phase 10.6 — recommendation engines.
//
// Each function returns a small, pre-shaped DTO list for one rail in the UI:
// "Investors to Watch", "Startups for You", "Professionals you might need".
//
// The recommendation logic is intentionally simple — we run real Mongo queries
// against existing data instead of a separate scoring service. That keeps the
// reasoning auditable ("why was this shown?" → "they backed two startups in
// your sector last week") and avoids the cold-start problem of a fancy model
// on a young product.

import mongoose from "mongoose";
import { User } from "@/models/User";
import { Startup } from "@/models/Startup";
import { Interest } from "@/models/Interest";
import { toId } from "@/server/actions/_util";
import type { Role } from "@/lib/types";

// "Investors to Watch" — active in viewer's sector, OR backed similar
// startups, OR are co-investors of investors the viewer already follows.
export async function recommendInvestors({
  userId,
  limit = 4,
}: {
  userId: string;
  limit?: number;
}) {
  if (!mongoose.Types.ObjectId.isValid(userId)) return [];
  const me = await User.findById(userId)
    .select("interestSectors followedUsers role investor")
    .lean<{
      interestSectors?: string[];
      followedUsers?: unknown[];
      role?: Role;
      investor?: { sectors?: string[] };
    }>();

  const sectors = new Set<string>([
    ...(me?.interestSectors ?? []),
    ...(me?.investor?.sectors ?? []),
  ]);
  const followedIds = (me?.followedUsers ?? []).map(toId).filter(Boolean);

  // Strategy 1: investors who recently backed startups in the viewer's
  // sector. The Interest.startup → Startup.sector join is small enough to
  // run as two queries instead of an aggregation pipeline.
  let sectorBackers: string[] = [];
  if (sectors.size > 0) {
    const startupsInSector = await Startup.find({ sector: { $in: Array.from(sectors) } })
      .select("_id")
      .limit(200)
      .lean<{ _id: unknown }[]>();
    const startupIds = startupsInSector.map((s) => s._id);
    if (startupIds.length > 0) {
      const interests = await Interest.find({
        startup: { $in: startupIds },
        status: { $in: ["interested", "in-discussion", "soft-committed", "committed"] },
      })
        .sort({ updatedAt: -1 })
        .limit(100)
        .lean<{ investor?: unknown }[]>();
      sectorBackers = interests.map((i) => toId(i.investor)).filter(Boolean);
    }
  }

  // Strategy 2: co-investors — other investors who showed interest in the
  // same startups the user's followees did. Limited to one hop to keep query
  // bounded.
  let coInvestors: string[] = [];
  if (followedIds.length > 0) {
    const sharedStartups = await Interest.find({ investor: { $in: followedIds } })
      .select("startup")
      .limit(200)
      .lean<{ startup?: unknown }[]>();
    const sharedIds = sharedStartups.map((i) => i.startup).filter(Boolean);
    if (sharedIds.length > 0) {
      const others = await Interest.find({
        startup: { $in: sharedIds },
        investor: { $nin: [...followedIds, new mongoose.Types.ObjectId(userId)] },
      })
        .limit(100)
        .lean<{ investor?: unknown }[]>();
      coInvestors = others.map((i) => toId(i.investor)).filter(Boolean);
    }
  }

  // Rank candidates by frequency (more sector matches + more co-invest
  // overlap = higher rank).
  const tally = new Map<string, number>();
  for (const id of sectorBackers) tally.set(id, (tally.get(id) ?? 0) + 2);
  for (const id of coInvestors) tally.set(id, (tally.get(id) ?? 0) + 1);
  tally.delete(userId);
  const ranked = Array.from(tally.entries()).sort((a, b) => b[1] - a[1]);

  // Fallback: if we have no signal, show recently verified investors so the
  // rail isn't ever empty on a fresh account.
  let candidateIds = ranked.slice(0, limit * 2).map(([id]) => id);
  if (candidateIds.length < limit) {
    const fallback = await User.find({
      role: "investor",
      _id: { $ne: new mongoose.Types.ObjectId(userId) },
      ...(followedIds.length > 0
        ? { _id: { $nin: followedIds.map((id) => new mongoose.Types.ObjectId(id)) } }
        : {}),
    })
      .sort({ verified: -1, createdAt: -1 })
      .limit(limit)
      .select("_id")
      .lean<{ _id: unknown }[]>();
    for (const f of fallback) {
      const id = toId(f._id);
      if (!candidateIds.includes(id)) candidateIds.push(id);
    }
  }
  candidateIds = candidateIds.slice(0, limit);

  if (candidateIds.length === 0) return [];

  const users = await User.find({
    _id: { $in: candidateIds.map((id) => new mongoose.Types.ObjectId(id)) },
  })
    .select("name avatarUrl investor verified")
    .lean<
      {
        _id: unknown;
        name?: string;
        avatarUrl?: string;
        verified?: boolean;
        investor?: { firm?: string; title?: string };
      }[]
    >();

  // Preserve the rank order from candidateIds.
  const byId = new Map(users.map((u) => [toId(u._id), u] as const));
  return candidateIds
    .map((id) => byId.get(id))
    .filter((u): u is NonNullable<typeof u> => !!u)
    .map((u) => ({
      id: toId(u._id),
      name: u.name ?? "Investor",
      sub: [u.investor?.title, u.investor?.firm].filter(Boolean).join(" @ ") || "Investor",
      avatarUrl: u.avatarUrl,
      verified: !!u.verified,
      reason:
        sectorBackers.includes(toId(u._id))
          ? "Active in your sector"
          : coInvestors.includes(toId(u._id))
          ? "Co-investor in your network"
          : "Recently verified",
    }));
}

// "Startups for You" — match user's interest sectors, exclude unlisted, prefer
// raising-now startups. Run only for investors.
export async function recommendStartups({
  userId,
  limit = 5,
}: {
  userId: string;
  limit?: number;
}) {
  if (!mongoose.Types.ObjectId.isValid(userId)) return [];
  const me = await User.findById(userId)
    .select("interestSectors investor")
    .lean<{ interestSectors?: string[]; investor?: { sectors?: string[]; stages?: string[] } }>();
  const sectors = Array.from(
    new Set([...(me?.interestSectors ?? []), ...(me?.investor?.sectors ?? [])])
  );

  const query: Record<string, unknown> = { visibility: "public" };
  if (sectors.length > 0) query.sector = { $in: sectors };
  if (me?.investor?.stages?.length) query.stage = { $in: me.investor.stages };

  const startups = await Startup.find(query)
    .sort({ askAmount: -1, verified: -1, createdAt: -1 })
    .limit(limit)
    .lean<
      {
        _id: unknown;
        name?: string;
        tagline?: string;
        sector?: string;
        stage?: string;
        askAmount?: number;
        verified?: boolean;
      }[]
    >();

  return startups.map((s) => ({
    id: toId(s._id),
    name: s.name ?? "Startup",
    tagline: s.tagline ?? "",
    sector: s.sector ?? "",
    stage: s.stage ?? "",
    raising: s.askAmount ? `₹${(s.askAmount / 10_000_000).toFixed(1)}Cr` : "—",
    verified: !!s.verified,
  }));
}

// "Professionals you might need" — keyed off the viewer's startup stage.
// Idea-stage founders need incorporation help (lawyers), Series-A founders
// need term-sheet review (lawyers + CAs), etc.
const STAGE_PROFESSIONALS: Record<string, { role: Role; pitch: string }[]> = {
  idea: [
    { role: "lawyer", pitch: "Incorporation & founders' agreement" },
    { role: "ca", pitch: "Set up books & GST" },
  ],
  "pre-seed": [
    { role: "lawyer", pitch: "SAFE / convertible-note review" },
    { role: "ca", pitch: "Burn-rate model" },
  ],
  seed: [
    { role: "lawyer", pitch: "Term-sheet review" },
    { role: "ca", pitch: "Investor reporting setup" },
  ],
  "series-a": [
    { role: "lawyer", pitch: "Series A docs & ESOP plan" },
    { role: "ca", pitch: "Tax-efficient cap table" },
  ],
};

export async function recommendProfessionals({
  userId,
  limit = 3,
}: {
  userId: string;
  limit?: number;
}) {
  if (!mongoose.Types.ObjectId.isValid(userId)) return [];
  // Pull the founder's first startup's stage (most users have 1).
  const myStartup = await Startup.findOne({ owner: userId })
    .sort({ createdAt: -1 })
    .select("stage")
    .lean<{ stage?: string }>();
  const stage = myStartup?.stage ?? "idea";
  const pitches = STAGE_PROFESSIONALS[stage] ?? STAGE_PROFESSIONALS.idea;

  const out: Array<{
    id: string;
    name: string;
    role: Role;
    pitch: string;
    avatarUrl?: string;
    headline?: string;
  }> = [];
  for (const p of pitches) {
    const u = await User.findOne({
      role: p.role,
      verified: true,
    })
      .sort({ "consultant.avgRating": -1, "consultant.completedBookings": -1 })
      .select("name avatarUrl consultant")
      .lean<{
        _id: unknown;
        name?: string;
        avatarUrl?: string;
        consultant?: { specialization?: string[] };
      }>();
    if (u) {
      out.push({
        id: toId(u._id),
        name: u.name ?? "Professional",
        role: p.role,
        pitch: p.pitch,
        avatarUrl: u.avatarUrl,
        headline: u.consultant?.specialization?.[0],
      });
    }
    if (out.length >= limit) break;
  }
  return out;
}
