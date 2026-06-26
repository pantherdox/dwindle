import "server-only";
import { FundingTicker } from "@/models/News";
import { fetchFeed, parseFeed } from "@/lib/news/rss";

// Crunchbase free tier doesn't give us a clean machine-readable feed, but
// Crunchbase News and YourStory's funding tag both emit RSS we can parse. We
// extract amounts and round labels from titles with regex.
const FUNDING_FEEDS = [
  { url: "https://news.crunchbase.com/sections/venture/feed/", geo: "global" as const },
  { url: "https://yourstory.com/category/funding/feed", geo: "india" as const },
];

const AMOUNT_RE = /\$\s?([\d.]+)\s?(million|billion|m|bn|b|k|crore|cr|lakh)\b/i;
const ROUND_RE = /\b(Seed|Pre-?Seed|Series\s?[A-G]|Bridge|Pre-?IPO|Growth|Strategic)\b/i;
const COMPANY_RE =
  /^([\p{Lu}][\p{L}0-9&.\- ']{1,40}?)\s+(?:raises|secures|closes|bags|nets|lands|picks\s+up)/iu;

export type FundingExtract = {
  company: string;
  amount?: string;
  amountUsd?: number;
  round?: string;
};

export function extractFundingFromTitle(title: string): FundingExtract | null {
  const comp = title.match(COMPANY_RE);
  if (!comp) return null;
  const company = comp[1].trim();
  const amt = title.match(AMOUNT_RE);
  const round = title.match(ROUND_RE);
  let amountUsd: number | undefined;
  let amount: string | undefined;
  if (amt) {
    const n = Number(amt[1]);
    const unit = amt[2].toLowerCase();
    amount = `$${amt[1]}${
      unit.startsWith("m") ? "M" : unit.startsWith("b") ? "B" : unit.startsWith("k") ? "K" : ""
    }`;
    if (unit.startsWith("b")) amountUsd = n * 1_000_000_000;
    else if (unit.startsWith("m")) amountUsd = n * 1_000_000;
    else if (unit.startsWith("k")) amountUsd = n * 1_000;
    else if (unit.startsWith("cr")) amountUsd = n * 120_000; // ₹ Cr → ≈ USD
    else if (unit.startsWith("lakh")) amountUsd = n * 1_200;
  }
  return {
    company,
    amount,
    amountUsd,
    round: round ? round[1].replace(/\s+/g, " ") : undefined,
  };
}

export async function scrapeFundingRounds(): Promise<{ feeds: number; inserted: number; skipped: number }> {
  let inserted = 0;
  let skipped = 0;
  for (const f of FUNDING_FEEDS) {
    try {
      const xml = await fetchFeed(f.url);
      const items = parseFeed(xml);
      for (const it of items) {
        const ext = extractFundingFromTitle(it.title);
        if (!ext) {
          skipped += 1;
          continue;
        }
        const dupe = await FundingTicker.findOne({
          company: ext.company,
          round: ext.round,
          publishedAt: {
            $gte: new Date(it.publishedAt.getTime() - 7 * 86_400_000),
            $lte: new Date(it.publishedAt.getTime() + 7 * 86_400_000),
          },
        }).lean();
        if (dupe) {
          skipped += 1;
          continue;
        }
        await FundingTicker.create({
          company: ext.company,
          amount: ext.amount,
          amountUsd: ext.amountUsd,
          round: ext.round,
          geo: f.geo,
          sourceUrl: it.link,
          publishedAt: it.publishedAt,
        });
        inserted += 1;
      }
    } catch {
      // Skip silently; the source can be retried on the next cron tick.
    }
  }
  return { feeds: FUNDING_FEEDS.length, inserted, skipped };
}
