// Phase 10.8 — empty-state suggestions.
//
// When global search returns nothing we do a cheap "prefix expansion": split
// the user's query into tokens, then probe each collection for names that
// *start with* any token. The result is a small list of well-known sectors,
// startup names, and hashtags the user can click as alternatives.
//
// This is intentionally not a fuzzy/typo-correction engine; we leave that for
// a future Meilisearch migration. Prefix expansion is enough to handle "fintec"
// → "fintech" and "wath" → "Watershed" without paying for a full trie.

import { Startup } from "@/models/Startup";
import { Post } from "@/models/Post";
import { startupVisibilityFilter } from "./visibility";

const STOP = new Set(["the", "a", "an", "of", "and", "or", "in", "on", "for", "to"]);

function tokenize(q: string): string[] {
  return q
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2 && !STOP.has(t));
}

function escapeRegex(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export async function suggestQueries(q: string, limit = 6): Promise<string[]> {
  const tokens = tokenize(q);
  if (tokens.length === 0) return [];
  const out = new Set<string>();

  // Probe public startup names — prefix match.
  const prefix = new RegExp(`^(${tokens.map(escapeRegex).join("|")})`, "i");
  const startups = await Startup.find(
    { ...startupVisibilityFilter(undefined), name: prefix },
    { name: 1 }
  )
    .limit(limit)
    .lean<{ name?: string }[]>();
  for (const s of startups) if (s.name) out.add(s.name);

  // Probe recent hashtags — quicker than scanning Post.content for prefixes.
  if (out.size < limit) {
    const tagAgg = await Post.aggregate([
      { $unwind: "$hashtags" },
      { $match: { hashtags: prefix } },
      { $group: { _id: "$hashtags", c: { $sum: 1 } } },
      { $sort: { c: -1 } },
      { $limit: limit - out.size },
    ]);
    for (const t of tagAgg) if (t._id) out.add(`#${t._id}`);
  }

  return Array.from(out).slice(0, limit);
}
