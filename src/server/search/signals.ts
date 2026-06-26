// Phase 10.5 — implicit-signal recorder. Insert-only; aggregation happens in
// the ranker (`server/feed/rank.ts`). Failures are swallowed so signal capture
// is never on the critical path of a user action.

import mongoose from "mongoose";
import { UserSignal } from "@/models/UserSignal";

type SignalKind =
  | "post.react"
  | "post.view"
  | "profile.view"
  | "startup.view"
  | "sector.search"
  | "hashtag.tap";

// Default weights map roughly to user effort/intent:
//   react > view > search.
const DEFAULT_WEIGHT: Record<SignalKind, number> = {
  "post.react": 3,
  "post.view": 1,
  "profile.view": 2,
  "startup.view": 2,
  "sector.search": 2,
  "hashtag.tap": 1,
};

export async function recordSignal({
  userId,
  kind,
  target,
  weight,
}: {
  userId: string;
  kind: SignalKind;
  target: string;
  weight?: number;
}) {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return;
  if (!target) return;
  try {
    await UserSignal.create({
      user: userId,
      kind,
      target,
      weight: weight ?? DEFAULT_WEIGHT[kind],
    });
  } catch {
    // intentional — signal capture must never break a user action
  }
}

// Sum of signal weights bucketed by target — used by the ranker to compute
// per-author / per-sector affinity. Recency decay is applied at read time
// (older signals weigh less) so we don't need a sweep job.
export async function affinityByTarget({
  userId,
  kind,
}: {
  userId: string;
  kind: SignalKind;
}): Promise<Map<string, number>> {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) return new Map();
  const rows = await UserSignal.aggregate([
    { $match: { user: new mongoose.Types.ObjectId(userId), kind } },
    {
      $group: {
        _id: "$target",
        score: {
          $sum: {
            // Linear decay over 30 days: a signal from today contributes
            // `weight`, a 30-day-old one contributes 0.
            $multiply: [
              "$weight",
              {
                $max: [
                  0,
                  {
                    $subtract: [
                      1,
                      {
                        $divide: [
                          { $subtract: [new Date(), "$createdAt"] },
                          1000 * 60 * 60 * 24 * 30,
                        ],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        },
      },
    },
  ]);
  const out = new Map<string, number>();
  for (const r of rows) out.set(String(r._id), r.score);
  return out;
}
