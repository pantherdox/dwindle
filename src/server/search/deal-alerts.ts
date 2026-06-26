// Phase 10.4 — deal alert evaluator. Runs from the `/api/cron/deal-alerts`
// route every ~5 minutes (vercel.json). For each SavedSearch with alerts
// enabled, scan startups created after the watermark that match the saved
// filter and query, then bell + email the owner. Bump the watermark on success.
//
// Acceptance: "Saved search → new matching startup → email + bell
// notification within 5 minutes".
//
// We deliberately don't batch per-user: each saved search alerts independently
// so the bell payload can deep-link the user back into the explore filters
// that triggered it.

import { SavedSearch } from "@/models/SavedSearch";
import { Startup } from "@/models/Startup";
import { dispatchNotification } from "@/server/actions/notifications";
import { startupVisibilityFilter } from "./visibility";
import { toId } from "@/server/actions/_util";
import type { Role } from "@/lib/types";

export type DealAlertSummary = {
  scanned: number;
  notified: number;
  errors: number;
};

export async function runDealAlerts(): Promise<DealAlertSummary> {
  const summary: DealAlertSummary = { scanned: 0, notified: 0, errors: 0 };

  const saved = await SavedSearch.find({
    alertsEnabled: true,
    kind: "startups",
  })
    .populate({ path: "user", select: "_id role" })
    .lean<
      {
        _id: unknown;
        user?: { _id?: unknown; role?: Role };
        name?: string;
        query?: string;
        filters?: {
          sector?: string;
          stage?: string;
          geography?: string;
          verifiedOnly?: boolean;
          raisingOnly?: boolean;
        };
        lastAlertedAt?: Date;
      }[]
    >();

  for (const ss of saved) {
    summary.scanned += 1;
    const userId = toId(ss.user?._id);
    if (!userId) continue;
    const since = ss.lastAlertedAt ?? new Date(Date.now() - 24 * 60 * 60 * 1000);
    try {
      const query: Record<string, unknown> = {
        ...startupVisibilityFilter(ss.user?.role),
        createdAt: { $gt: since },
      };
      if (ss.filters?.sector) query.sector = ss.filters.sector;
      if (ss.filters?.stage) query.stage = ss.filters.stage;
      if (ss.filters?.geography) query.geography = ss.filters.geography;
      if (ss.filters?.verifiedOnly) query.verified = true;
      if (ss.filters?.raisingOnly) query.askAmount = { $gt: 0 };
      if (ss.query && ss.query.trim()) query.$text = { $search: ss.query };

      const matches = await Startup.find(query)
        .sort({ createdAt: -1 })
        .limit(5)
        .lean<{ _id: unknown; name?: string; sector?: string; stage?: string }[]>();

      if (matches.length === 0) {
        // Still bump the watermark so we don't keep re-scanning the same
        // empty range on every cron tick.
        await SavedSearch.updateOne(
          { _id: ss._id },
          { $set: { lastAlertedAt: new Date() } }
        );
        continue;
      }

      // Send one digest-style notification per saved search per run. If a
      // search matches 10 new startups in a 5-minute window the user gets one
      // bell row, not ten — keeps the inbox sane.
      const firstName = matches[0].name ?? "A startup";
      const more = matches.length > 1 ? ` and ${matches.length - 1} more` : "";
      const url = buildSearchUrl(ss);

      await dispatchNotification({
        userId,
        type: "interest",
        payload: {
          title: `New deal flow: ${firstName}${more}`,
          body: `Matches your saved search "${ss.name ?? "Untitled"}"`,
          url,
          meta: {
            savedSearchId: toId(ss._id),
            startupIds: matches.map((m) => toId(m._id)),
          },
        },
        pushPayload: {
          title: `${firstName}${more}`,
          body: `New match for "${ss.name ?? "Untitled"}"`,
          url,
        },
      });

      await SavedSearch.updateOne(
        { _id: ss._id },
        { $set: { lastAlertedAt: new Date() } }
      );
      summary.notified += 1;
    } catch (err) {
      console.error("[deal-alerts] saved-search failed", toId(ss._id), err);
      summary.errors += 1;
    }
  }

  return summary;
}

function buildSearchUrl(ss: {
  query?: string;
  filters?: {
    sector?: string;
    stage?: string;
    geography?: string;
    verifiedOnly?: boolean;
    raisingOnly?: boolean;
  };
}) {
  const p = new URLSearchParams();
  if (ss.query) p.set("q", ss.query);
  if (ss.filters?.sector) p.set("sector", ss.filters.sector);
  if (ss.filters?.stage) p.set("stage", ss.filters.stage);
  if (ss.filters?.geography) p.set("geography", ss.filters.geography);
  if (ss.filters?.verifiedOnly) p.set("verifiedOnly", "1");
  if (ss.filters?.raisingOnly) p.set("raisingOnly", "1");
  return `/explore?${p.toString()}`;
}

