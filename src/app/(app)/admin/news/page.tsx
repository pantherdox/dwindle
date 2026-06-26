import {
  adminListSources,
  adminListFundingEntries,
  adminListSpotlights,
} from "@/server/actions/news";
import { NewsSourcesShell } from "@/components/admin/news-sources-shell";

export default async function AdminNewsPage() {
  const [sources, ticker, spotlights] = await Promise.all([
    adminListSources(),
    adminListFundingEntries(50),
    adminListSpotlights(),
  ]);
  return (
    <div className="space-y-4">
      <div>
        <h2 className="font-display text-xl font-semibold">News & funding</h2>
        <p className="text-sm text-text-muted">
          RSS sources, manual ticker entries, and community spotlights.
        </p>
      </div>
      <NewsSourcesShell sources={sources} ticker={ticker} spotlights={spotlights} />
    </div>
  );
}
