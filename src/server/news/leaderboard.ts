import "server-only";
import { FundingTicker, WeeklyLeaderboard } from "@/models/News";
import { isoWeekKey, weekBounds } from "@/lib/news/hash";

export async function recomputeWeeklyLeaderboard(at: Date = new Date()) {
  // We compute "last full week" — i.e. the week that ended at the most recent
  // Monday 00:00 UTC. Running on the Monday 00:00 UTC cron means `at` is just
  // past the boundary, so we go one tick back to land in the prior week.
  const tickBack = new Date(at.getTime() - 60 * 1000);
  const { start, end } = weekBounds(tickBack);
  const weekKey = isoWeekKey(start);

  const rows = await FundingTicker.find({
    publishedAt: { $gte: start, $lt: end },
  })
    .sort({ amountUsd: -1, publishedAt: -1 })
    .limit(20)
    .lean<{
      company?: string;
      amount?: string;
      amountUsd?: number;
      round?: string;
      sector?: string;
      geo?: string;
    }[]>();

  const entries = rows.map((r, i) => ({
    rank: i + 1,
    company: r.company ?? "Company",
    amount: r.amount ?? "—",
    amountUsd: r.amountUsd ?? 0,
    round: r.round ?? "",
    sector: r.sector ?? "",
    geo: r.geo ?? "global",
  }));

  await WeeklyLeaderboard.updateOne(
    { weekKey },
    { $set: { weekStart: start, weekEnd: end, entries } },
    { upsert: true }
  );
  return { weekKey, count: entries.length };
}
