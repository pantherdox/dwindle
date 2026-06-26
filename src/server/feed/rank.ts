// Phase 10.5 — personalised feed ranking.
//
// Pure function: given a list of candidate posts and the viewer's signal
// profile, return them re-sorted by a weighted score. The candidate fetch
// stays in `server/actions/posts.ts` so this module can be unit-tested with
// fake data and so the ranker can later be A/B-flagged (Phase 14) without
// touching the data layer.
//
// Score = role-fit weight  (founders see founder posts, etc.)
//       + recency decay    (24h half-life)
//       + author relevance (followed > co-engaged > stranger)
//       + sector affinity  (matches viewer's interestSectors)
//       - engagement floor (penalise posts that pulled 0 reactions after 24h)
//
// All weights are deliberately small and additive so the formula stays legible.
// If a real-world signal turns out to dominate, surface the tuning knob — do
// not rewrite the formula as a black box.

import type { Role } from "@/lib/types";

export type RankableAuthor = {
  id: string;
  role?: Role;
  followed?: boolean;
};

export type RankablePost = {
  id: string;
  author: RankableAuthor;
  hashtags: string[];
  createdAt: Date;
  reactionsCount: number;
  startupSector?: string;
};

export type ViewerProfile = {
  role: Role | undefined;
  followedUserIds: Set<string>;
  // Per-author affinity scores derived from implicit signals
  // (post reactions, profile views). Higher = stronger affinity.
  authorAffinity: Map<string, number>;
  interestSectors: Set<string>;
  // Phase 9 future hook — we leave the hashtag table empty for now.
  hashtagAffinity: Map<string, number>;
};

// One day in ms — used by both recency decay and the engagement-floor cutoff.
const ONE_DAY = 24 * 60 * 60 * 1000;

function recencyDecay(createdAt: Date): number {
  // Exponential decay with 24h half-life. Today's posts score 1.0, yesterday's
  // 0.5, two days ago 0.25, etc. Keeps a 1-week-old post on the page if the
  // affinity match is strong (a co-investor's old post still beats a stranger's
  // fresh one).
  const ageMs = Math.max(0, Date.now() - createdAt.getTime());
  return Math.pow(0.5, ageMs / ONE_DAY);
}

function roleFit(post: RankablePost, viewer: ViewerProfile): number {
  if (!viewer.role) return 0;
  // Investors prefer founder content (deal flow).
  if (viewer.role === "investor" && post.author.role === "founder") return 1.5;
  // Pros prefer in-domain content; we approximate with hashtag matches.
  if (viewer.role === "lawyer" && post.hashtags.includes("legal")) return 1.5;
  if (viewer.role === "ca" && post.hashtags.includes("finance")) return 1.5;
  // Founders enjoy a mild bias toward fellow-founder content and any post
  // tagged with their interest sectors.
  if (viewer.role === "founder" && post.author.role === "founder") return 0.5;
  return 0;
}

function authorRelevance(post: RankablePost, viewer: ViewerProfile): number {
  if (viewer.followedUserIds.has(post.author.id)) return 2.0;
  const affinity = viewer.authorAffinity.get(post.author.id) ?? 0;
  // Cap the affinity contribution at 1.5 so a single super-engaged author
  // doesn't dominate the feed.
  return Math.min(1.5, affinity / 5);
}

function sectorAffinity(post: RankablePost, viewer: ViewerProfile): number {
  if (!post.startupSector) return 0;
  return viewer.interestSectors.has(post.startupSector) ? 1.0 : 0;
}

function engagementFloor(post: RankablePost): number {
  const ageMs = Date.now() - post.createdAt.getTime();
  if (ageMs <= ONE_DAY) return 0;
  // After 24h, posts that pulled zero reactions get a stiff penalty — they
  // failed the social proof test, so down-rank them aggressively.
  return post.reactionsCount === 0 ? -2.0 : 0;
}

export type RankedPost<P extends RankablePost> = P & { _rankScore: number };

export function rankFeed<P extends RankablePost>(
  posts: P[],
  viewer: ViewerProfile
): RankedPost<P>[] {
  const scored = posts.map((p) => {
    const score =
      roleFit(p, viewer) +
      recencyDecay(p.createdAt) +
      authorRelevance(p, viewer) +
      sectorAffinity(p, viewer) +
      engagementFloor(p);
    return Object.assign({}, p, { _rankScore: score }) as RankedPost<P>;
  });
  scored.sort((a, b) => b._rankScore - a._rankScore);
  return scored;
}
