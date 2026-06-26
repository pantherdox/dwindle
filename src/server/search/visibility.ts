import type { Role } from "@/lib/types";

// Phase 10 acceptance — "Search results respect visibility rules
// (Investor-only / Unlisted startups don't leak)".
//
// `public`   — everyone
// `investor-only` — investors and admins
// `unlisted` — never appears in search; only accessible by direct link to its
//              owner / explicit collaborators (enforced elsewhere)
export function startupVisibilityFilter(role: Role | undefined) {
  if (role === "admin") return { visibility: { $in: ["public", "investor-only"] } };
  if (role === "investor") return { visibility: { $in: ["public", "investor-only"] } };
  return { visibility: "public" };
}
