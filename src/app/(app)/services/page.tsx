import { listServices } from "@/server/actions/services";
import { ServicesBrowseShell } from "@/components/services/browse-shell";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, key: string) {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

function pickInt(sp: SP, key: string) {
  const v = pickStr(sp, key);
  if (!v) return undefined;
  const n = Number(v);
  return Number.isFinite(n) ? n : undefined;
}

export default async function ServicesBrowsePage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const sp = await searchParams;
  const q = pickStr(sp, "q");
  const category = pickStr(sp, "category");
  const role = (pickStr(sp, "role") as "lawyer" | "ca" | "any" | undefined) ?? undefined;
  const pricingModel = (pickStr(sp, "pricing") as
    | "fixed"
    | "hourly"
    | "retainer"
    | undefined) ?? undefined;
  const priceMin = pickInt(sp, "min");
  const priceMax = pickInt(sp, "max");

  const data = await listServices({ q, category, role, pricingModel, priceMin, priceMax });
  return (
    <ServicesBrowseShell
      services={data.services}
      total={data.total}
      filters={{ q: q ?? "", category: category ?? "", role: role ?? "any", pricingModel, priceMin, priceMax }}
    />
  );
}
