import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { UserPlus } from "lucide-react";
import { getTrendingHashtags, getInvestorsToWatch } from "@/server/actions/posts";
import { ProfessionalsYouMightNeed } from "./recommendations";

export async function TrendingRail({ role }: { role?: string }) {
  const [tags, investors] = await Promise.all([getTrendingHashtags(5), getInvestorsToWatch(4)]);
  return (
    <>
      <Card className="p-5">
        <h3 className="font-display text-base font-semibold mb-3">Trending in Startups</h3>
        {tags.length === 0 ? (
          <p className="text-sm text-text-dim">No trends yet.</p>
        ) : (
          <ul className="space-y-3">
            {tags.map((t) => (
              <li key={t.tag}>
                <Link
                  href={`/search?q=${encodeURIComponent(t.tag.replace(/^#/, ""))}`}
                  className="block hover:opacity-90"
                >
                  <div className="text-sm font-medium text-text">{t.tag}</div>
                  <div className="text-xs text-text-dim">{t.count} posts</div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card className="p-5">
        <h3 className="font-display text-base font-semibold mb-3">Investors to Watch</h3>
        {investors.length === 0 ? (
          <p className="text-sm text-text-dim">No investors yet.</p>
        ) : (
          <ul className="space-y-3">
            {investors.map((p) => (
              <li key={p.id} className="flex items-center gap-3">
                <Avatar name={p.name} src={p.avatarUrl} size="md" />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{p.name}</div>
                  <div className="text-xs text-text-dim truncate">{p.sub}</div>
                </div>
                <button
                  aria-label={`Follow ${p.name}`}
                  className="h-8 w-8 rounded-lg border border-border text-text-muted hover:text-text hover:border-border-strong inline-flex items-center justify-center"
                >
                  <UserPlus size={14} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {role === "founder" && <ProfessionalsYouMightNeed />}
    </>
  );
}
