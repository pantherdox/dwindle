// Minimal RSS/Atom parser. We avoid pulling in a heavyweight dependency for
// what is, on the wire, a small XML document. Handles the dialects emitted by
// TechCrunch, YourStory, Inc42, Reuters and Crunchbase News — which is what we
// poll. Tags we don't understand are ignored.

export type RssItem = {
  title: string;
  link: string;
  description?: string;
  imageUrl?: string;
  author?: string;
  publishedAt: Date;
};

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => String.fromCharCode(parseInt(n, 16)));
}

function stripHtml(s: string): string {
  return decode(s).replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
}

function firstMatch(xml: string, tag: string): string | undefined {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i");
  const m = xml.match(re);
  return m ? decode(m[1]).trim() : undefined;
}

function attrMatch(xml: string, tag: string, attr: string): string | undefined {
  const re = new RegExp(`<${tag}[^>]*\\b${attr}="([^"]+)"[^>]*/?>`, "i");
  const m = xml.match(re);
  return m ? decode(m[1]) : undefined;
}

function parseDate(s: string | undefined): Date {
  if (!s) return new Date();
  const d = new Date(s);
  return isNaN(d.getTime()) ? new Date() : d;
}

function extractImage(blob: string): string | undefined {
  const enc = blob.match(/<enclosure[^>]*\burl="([^"]+)"/i);
  if (enc) return decode(enc[1]);
  const media = blob.match(/<media:content[^>]*\burl="([^"]+)"/i);
  if (media) return decode(media[1]);
  const thumb = blob.match(/<media:thumbnail[^>]*\burl="([^"]+)"/i);
  if (thumb) return decode(thumb[1]);
  const img = blob.match(/<img[^>]*\bsrc="([^"]+)"/i);
  if (img) return decode(img[1]);
  return undefined;
}

export function parseFeed(xml: string): RssItem[] {
  const items: RssItem[] = [];
  // RSS 2.0 <item>
  const itemRe = /<item[\s>][\s\S]*?<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = itemRe.exec(xml))) {
    const blob = m[0];
    const title = firstMatch(blob, "title") ?? "";
    const link =
      firstMatch(blob, "link") ?? attrMatch(blob, "link", "href") ?? "";
    const desc =
      firstMatch(blob, "description") ??
      firstMatch(blob, "content:encoded") ??
      firstMatch(blob, "summary");
    const pub =
      firstMatch(blob, "pubDate") ??
      firstMatch(blob, "dc:date") ??
      firstMatch(blob, "published") ??
      firstMatch(blob, "updated");
    const author =
      firstMatch(blob, "dc:creator") ??
      firstMatch(blob, "author") ??
      undefined;
    if (!title || !link) continue;
    items.push({
      title: stripHtml(title),
      link: link.trim(),
      description: desc ? stripHtml(desc).slice(0, 500) : undefined,
      imageUrl: extractImage(blob),
      author: author ? stripHtml(author) : undefined,
      publishedAt: parseDate(pub),
    });
  }
  // Atom <entry>
  if (items.length === 0) {
    const entryRe = /<entry[\s>][\s\S]*?<\/entry>/gi;
    while ((m = entryRe.exec(xml))) {
      const blob = m[0];
      const title = firstMatch(blob, "title") ?? "";
      const link = attrMatch(blob, "link", "href") ?? firstMatch(blob, "id") ?? "";
      const desc = firstMatch(blob, "summary") ?? firstMatch(blob, "content");
      const pub = firstMatch(blob, "updated") ?? firstMatch(blob, "published");
      const author = firstMatch(blob, "name");
      if (!title || !link) continue;
      items.push({
        title: stripHtml(title),
        link: link.trim(),
        description: desc ? stripHtml(desc).slice(0, 500) : undefined,
        imageUrl: extractImage(blob),
        author: author ? stripHtml(author) : undefined,
        publishedAt: parseDate(pub),
      });
    }
  }
  return items;
}

// OG-image fallback. If the RSS item didn't carry a hero image, we scrape the
// linked page once for an <og:image> tag. Bounded by `timeoutMs` so a slow
// publisher can't stall the whole cron.
export async function fetchOgImage(url: string, timeoutMs = 4_000): Promise<string | undefined> {
  try {
    const ctl = new AbortController();
    const t = setTimeout(() => ctl.abort(), timeoutMs);
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: { "user-agent": "DwindleBot/1.0 (+https://dwindle.app)" },
    });
    clearTimeout(t);
    if (!res.ok) return undefined;
    const html = (await res.text()).slice(0, 200_000);
    const og =
      html.match(/<meta[^>]*\bproperty=["']og:image(?::secure_url)?["'][^>]*\bcontent=["']([^"']+)["']/i) ??
      html.match(/<meta[^>]*\bname=["']twitter:image["'][^>]*\bcontent=["']([^"']+)["']/i);
    return og ? og[1] : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchFeed(url: string, timeoutMs = 10_000): Promise<string> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctl.signal,
      headers: {
        "user-agent": "DwindleBot/1.0 (+https://dwindle.app)",
        accept: "application/rss+xml, application/atom+xml, application/xml, text/xml",
      },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}
