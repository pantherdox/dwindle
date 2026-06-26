// Phase 10.2/10.3 — global multiplexer. Runs every scoped searcher in
// parallel, groups by content kind, and returns a compact shape sized for
// the topbar popover.

import {
  searchStartups,
  searchPeople,
  searchPosts,
  searchThreads,
  searchNews,
  type SearchHit,
} from "./scoped";
import { suggestQueries } from "./suggest";
import type { Role } from "@/lib/types";

export type GlobalSearchResult = {
  q: string;
  total: number;
  groups: Record<SearchHit["kind"], SearchHit[]>;
  // Populated only when every group is empty — these are prefix-expanded
  // suggestions the empty-state UX surfaces (Phase 10.8).
  suggestions: string[];
  tookMs: number;
};

const EMPTY_GROUPS = (): Record<SearchHit["kind"], SearchHit[]> => ({
  startup: [],
  person: [],
  post: [],
  thread: [],
  news: [],
});

export async function globalSearch({
  q,
  role,
  perGroup = 5,
}: {
  q: string;
  role: Role | undefined;
  perGroup?: number;
}): Promise<GlobalSearchResult> {
  const started = Date.now();
  const trimmed = q.trim();
  if (!trimmed) {
    return { q, total: 0, groups: EMPTY_GROUPS(), suggestions: [], tookMs: 0 };
  }

  const [startups, people, posts, threads, news] = await Promise.all([
    searchStartups({ q: trimmed, role, limit: perGroup }),
    searchPeople({ q: trimmed, limit: perGroup }),
    searchPosts({ q: trimmed, limit: perGroup }),
    searchThreads({ q: trimmed, limit: perGroup }),
    searchNews({ q: trimmed, limit: perGroup }),
  ]);

  const groups: Record<SearchHit["kind"], SearchHit[]> = {
    startup: startups,
    person: people,
    post: posts,
    thread: threads,
    news,
  };
  const total =
    startups.length + people.length + posts.length + threads.length + news.length;

  // Phase 10.8 empty-state: only compute when we have nothing to show — saves
  // a Mongo round-trip on the happy path.
  const suggestions = total === 0 ? await suggestQueries(trimmed) : [];

  return { q, total, groups, suggestions, tookMs: Date.now() - started };
}
