"use server";
//
// Phase 10 — server actions exposed to the client (topbar + /search page +
// Investor-Pro saved-search panel).
//
// Why server actions and not just the route handler? The route handler powers
// the live-suggest topbar (one network round-trip per keystroke pause). The
// actions below cover the rarer-but-stateful surfaces — record a signal,
// pin/unpin a saved search — where colocating the call with the React tree is
// nicer than wiring an API endpoint.

import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { requireAuth, toId } from "./_util";
import { SavedSearch } from "@/models/SavedSearch";
import { User } from "@/models/User";
import { userPlan } from "@/lib/payments/gating";
import { planAllows } from "@/lib/payments/plans";
import { globalSearch } from "@/server/search/global";
import { searchStartups } from "@/server/search/scoped";
import { recordSignal } from "@/server/search/signals";

export async function quickSearch(input: { q: string }) {
  const ctx = await requireAuth();
  const q = String(input.q ?? "").slice(0, 100);
  if (!q.trim()) {
    return {
      q,
      total: 0,
      groups: { startup: [], person: [], post: [], thread: [], news: [] },
      suggestions: [],
      tookMs: 0,
    } as Awaited<ReturnType<typeof globalSearch>>;
  }
  return globalSearch({ q, role: ctx.role });
}

const RecordSignal = z.object({
  kind: z.enum([
    "post.react",
    "post.view",
    "profile.view",
    "startup.view",
    "sector.search",
    "hashtag.tap",
  ]),
  target: z.string().min(1).max(200),
});

export async function recordUserSignal(input: z.infer<typeof RecordSignal>) {
  const ctx = await requireAuth();
  const data = RecordSignal.parse(input);
  await recordSignal({ userId: ctx.userId, kind: data.kind, target: data.target });
  return { ok: true };
}

// === Saved searches (Investor-Pro) =========================================

const FilterSchema = z.object({
  sector: z.string().max(40).optional(),
  stage: z.string().max(40).optional(),
  geography: z.string().max(40).optional(),
  verifiedOnly: z.boolean().optional(),
  raisingOnly: z.boolean().optional(),
});

const CreateSaved = z.object({
  name: z.string().min(1).max(80),
  query: z.string().max(120).default(""),
  filters: FilterSchema.optional(),
  alertsEnabled: z.boolean().optional(),
});

async function ensureSavedSearchAllowed(userId: string) {
  const plan = await userPlan(userId);
  if (!planAllows(plan, "deal-alerts")) {
    throw new Error("UPGRADE_REQUIRED");
  }
}

export async function listSavedSearches() {
  const ctx = await requireAuth();
  const rows = await SavedSearch.find({ user: ctx.userId })
    .sort({ createdAt: -1 })
    .lean<
      {
        _id: unknown;
        name?: string;
        query?: string;
        kind?: string;
        filters?: Record<string, unknown>;
        alertsEnabled?: boolean;
        lastAlertedAt?: Date;
        createdAt?: Date;
      }[]
    >();
  return rows.map((r) => ({
    id: toId(r._id),
    name: r.name ?? "Saved search",
    query: r.query ?? "",
    kind: r.kind ?? "startups",
    filters: r.filters ?? {},
    alertsEnabled: r.alertsEnabled !== false,
    lastAlertedAt: r.lastAlertedAt?.toISOString() ?? null,
  }));
}

export async function createSavedSearch(input: z.infer<typeof CreateSaved>) {
  const ctx = await requireAuth();
  await ensureSavedSearchAllowed(ctx.userId);
  const data = CreateSaved.parse(input);
  const doc = await SavedSearch.create({
    user: ctx.userId,
    name: data.name,
    query: data.query,
    filters: data.filters ?? {},
    alertsEnabled: data.alertsEnabled !== false,
    // Watermark seeded to *now* so we never backfill alerts for legacy rows.
    lastAlertedAt: new Date(),
  });
  revalidatePath("/explore");
  revalidatePath("/search");
  return { id: toId(doc._id) };
}

export async function deleteSavedSearch(id: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("INVALID_ID");
  await SavedSearch.deleteOne({ _id: id, user: ctx.userId });
  revalidatePath("/explore");
  revalidatePath("/search");
  return { ok: true };
}

export async function runSavedSearch(id: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(id)) throw new Error("INVALID_ID");
  const ss = await SavedSearch.findOne({ _id: id, user: ctx.userId }).lean<{
    query?: string;
    filters?: Record<string, unknown>;
  }>();
  if (!ss) return [];
  return searchStartups({
    q: ss.query ?? "",
    role: ctx.role,
    limit: 24,
    filters: ss.filters as Parameters<typeof searchStartups>[0]["filters"],
  });
}

// === 10.7 onboarding: seed interest sectors ================================

const SeedInterests = z.object({
  sectors: z.array(z.string().min(1).max(40)).min(1).max(8),
});

export async function seedInterestSectors(input: z.infer<typeof SeedInterests>) {
  const ctx = await requireAuth();
  const data = SeedInterests.parse(input);
  await User.updateOne(
    { _id: ctx.userId },
    { $set: { interestSectors: data.sectors } }
  );
  revalidatePath("/home");
  return { ok: true };
}
