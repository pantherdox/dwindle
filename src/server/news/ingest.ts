import "server-only";
import { News, NewsSource } from "@/models/News";
import { fetchFeed, fetchOgImage, parseFeed } from "@/lib/news/rss";
import { titleHash, urlHash } from "@/lib/news/hash";

type SourceLean = {
  _id: unknown;
  name?: string;
  url?: string;
  category?: string;
  geo?: "india" | "global";
  isActive?: boolean;
};

export type IngestResult = {
  source: string;
  fetched: number;
  inserted: number;
  skipped: number;
  error?: string;
};

// Pull every active source once. Per-source failures are isolated — one bad
// feed shouldn't poison the whole run.
export async function pollAllSources(opts?: { ogScrape?: boolean }): Promise<IngestResult[]> {
  const sources = await NewsSource.find({ isActive: true }).lean<SourceLean[]>();
  const results: IngestResult[] = [];
  for (const s of sources) {
    results.push(await pollSource(s, opts));
  }
  return results;
}

async function pollSource(s: SourceLean, opts?: { ogScrape?: boolean }): Promise<IngestResult> {
  const out: IngestResult = { source: s.name ?? "?", fetched: 0, inserted: 0, skipped: 0 };
  try {
    const xml = await fetchFeed(s.url ?? "");
    const items = parseFeed(xml);
    out.fetched = items.length;
    for (const it of items) {
      const uHash = urlHash(it.link);
      const tHash = titleHash(it.title);
      const exists = await News.exists({ $or: [{ urlHash: uHash }, { titleHash: tHash }] });
      if (exists) {
        out.skipped += 1;
        continue;
      }
      let imageUrl = it.imageUrl;
      if (!imageUrl && opts?.ogScrape !== false) {
        imageUrl = await fetchOgImage(it.link);
      }
      try {
        await News.create({
          title: it.title,
          summary: it.description,
          source: s.name,
          sourceUrl: it.link,
          sourceId: s._id,
          imageUrl,
          category: s.category ?? "global",
          geo: s.geo ?? "global",
          author: it.author,
          publishedAt: it.publishedAt,
          urlHash: uHash,
          titleHash: tHash,
        });
        out.inserted += 1;
      } catch (e) {
        // Duplicate-key race — another ingest got there first. Treat as skip.
        if ((e as { code?: number }).code === 11000) out.skipped += 1;
        else throw e;
      }
    }
    await NewsSource.updateOne(
      { _id: s._id },
      { $set: { lastPolledAt: new Date(), lastError: null } }
    );
  } catch (e) {
    out.error = (e as Error).message;
    await NewsSource.updateOne(
      { _id: s._id },
      { $set: { lastPolledAt: new Date(), lastError: out.error } }
    );
  }
  return out;
}

// Phase 8.1 seed — registers the default sources mentioned in the PRD if the
// collection is empty. Idempotent.
const DEFAULT_SOURCES: Array<{ name: string; url: string; category: string; geo: "india" | "global" }> = [
  { name: "TechCrunch", url: "https://techcrunch.com/feed/", category: "global", geo: "global" },
  { name: "YourStory", url: "https://yourstory.com/feed", category: "india", geo: "india" },
  { name: "Inc42", url: "https://inc42.com/feed/", category: "india", geo: "india" },
  { name: "Reuters Tech", url: "https://www.reutersagency.com/feed/?best-topics=tech", category: "global", geo: "global" },
  { name: "The Information", url: "https://www.theinformation.com/feed", category: "global", geo: "global" },
  { name: "Crunchbase News", url: "https://news.crunchbase.com/feed/", category: "funding", geo: "global" },
];

export async function seedDefaultSources(): Promise<number> {
  let added = 0;
  for (const s of DEFAULT_SOURCES) {
    const r = await NewsSource.updateOne(
      { name: s.name },
      { $setOnInsert: { ...s, isActive: true } },
      { upsert: true }
    );
    if (r.upsertedCount) added += 1;
  }
  return added;
}
