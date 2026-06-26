import { listStartups, listProfessionals } from "@/server/actions/startups";
import { listSavedSearches } from "@/server/actions/search";
import { ExploreShell } from "@/components/explore/explore-shell";
import { ExploreFilters } from "@/components/explore/explore-filters";
import { SavedSearches } from "@/components/explore/saved-searches";
import { auth } from "@/lib/auth";
import { userPlan } from "@/lib/payments/gating";
import { planAllows } from "@/lib/payments/plans";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, key: string) {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

function pickBool(sp: SP, key: string) {
  const v = pickStr(sp, key);
  return v === "1" || v === "true";
}

export default async function ExplorePage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const tab = (pickStr(sp, "tab") as "startups" | "lawyers" | "cas") ?? "startups";
  const q = pickStr(sp, "q");
  const sector = pickStr(sp, "sector");
  const stage = pickStr(sp, "stage");
  const geography = pickStr(sp, "geography");
  const verifiedOnly = pickBool(sp, "verifiedOnly");
  const raisingOnly = pickBool(sp, "raisingOnly");

  const session = await auth();
  const plan = session?.user?.id ? await userPlan(session.user.id) : "free";
  const savedSearchAllowed = planAllows(plan, "deal-alerts");

  const [{ startups }, lawyers, cas, savedSearches] = await Promise.all([
    listStartups({
      q,
      sector,
      stage,
      geography,
      verifiedOnly,
      raisingOnly,
      limit: 18,
    }),
    listProfessionals({ role: "lawyer", q, limit: 18 }),
    listProfessionals({ role: "ca", q, limit: 18 }),
    savedSearchAllowed
      ? listSavedSearches().catch(() => [])
      : Promise.resolve([]),
  ]);

  return (
    <ExploreShell
      initialTab={tab}
      startups={startups}
      lawyers={lawyers.professionals}
      cas={cas.professionals}
      filters={
        <ExploreFilters
          initial={{ q, sector, stage, geography, verifiedOnly, raisingOnly }}
          savedSearchAllowed={savedSearchAllowed}
        />
      }
      savedSearches={
        savedSearchAllowed && tab === "startups" ? (
          <SavedSearches rows={savedSearches} />
        ) : null
      }
    />
  );
}
