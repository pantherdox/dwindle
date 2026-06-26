import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { getNewsInterests } from "@/server/actions/news";
import { InterestsForm } from "@/components/settings/interests-form";

export default async function InterestsSettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const prefs = await getNewsInterests();
  return (
    <div className="px-6 py-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-display mb-1">Interests</h1>
      <p className="text-sm text-text-muted mb-6">
        Pin the sectors and geography you care about. Your News page reorders accordingly.
      </p>
      <InterestsForm initial={prefs} />
    </div>
  );
}
