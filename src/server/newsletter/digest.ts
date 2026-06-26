import "server-only";
import {
  EditorialPiece,
  FundingTicker,
  NewsletterSubscription,
  Spotlight,
} from "@/models/News";
import { Post } from "@/models/Post";
import { Startup } from "@/models/Startup";
import { sendEmail } from "@/server/email/send";
import { renderWeeklyDigestHtml, type DigestData } from "./template";

// Phase 8.5 — build the data bundle that hydrates the React-Email template,
// then fan out one send per active subscription. Bounded concurrency: we walk
// the list sequentially so we never burst Resend's rate limit.
async function buildDigest(): Promise<DigestData> {
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const [funding, editorial, threads, spotlights] = await Promise.all([
    FundingTicker.find({ publishedAt: { $gte: since } })
      .sort({ amountUsd: -1, publishedAt: -1 })
      .limit(5)
      .lean<{ company?: string; amount?: string; round?: string }[]>(),
    EditorialPiece.findOne({ status: "published", publishedAt: { $gte: since } })
      .sort({ publishedAt: -1 })
      .lean<{ title?: string; subtitle?: string; slug?: string; heroImageUrl?: string }>(),
    Post.find({ createdAt: { $gte: since } })
      .sort({ reactionsCount: -1, commentsCount: -1 })
      .limit(3)
      .populate({ path: "author", select: "name" })
      .lean<{
        _id: unknown;
        content?: string;
        author?: { name?: string };
        reactionsCount?: number;
        commentsCount?: number;
      }[]>(),
    Spotlight.find({ startsAt: { $lte: new Date() }, endsAt: { $gte: new Date() } })
      .limit(2)
      .populate({ path: "user", select: "name founder consultant investor" })
      .lean<{
        _id: unknown;
        blurb?: string;
        user?: {
          name?: string;
          founder?: { headline?: string };
          investor?: { firm?: string };
          consultant?: { specialization?: string[] };
        };
      }[]>(),
  ]);

  // 2 spotlight startups (filling in if spotlights are thin)
  let startups: { name: string; tagline: string }[] = spotlights
    .filter((s) => s.user)
    .map((s) => ({
      name: s.user?.name ?? "Spotlight",
      tagline:
        s.blurb ||
        s.user?.founder?.headline ||
        s.user?.investor?.firm ||
        s.user?.consultant?.specialization?.[0] ||
        "Featured this week",
    }));
  if (startups.length < 2) {
    const more = await Startup.find({ visibility: "public" })
      .sort({ interestedCount: -1, createdAt: -1 })
      .limit(2 - startups.length)
      .lean<{ name?: string; tagline?: string }[]>();
    startups = startups.concat(
      more.map((s) => ({ name: s.name ?? "Startup", tagline: s.tagline ?? "" }))
    );
  }

  return {
    funding: funding.map((f) => ({
      company: f.company ?? "Company",
      amount: f.amount ?? "—",
      round: f.round ?? "",
    })),
    editorial: editorial
      ? {
          title: editorial.title ?? "",
          subtitle: editorial.subtitle ?? "",
          url: editorial.slug ? `/news/editorial/${editorial.slug}` : "/news",
          heroImageUrl: editorial.heroImageUrl,
        }
      : null,
    threads: threads.map((t) => ({
      excerpt: (t.content ?? "").slice(0, 160),
      author: t.author?.name ?? "Member",
      reactions: (t.reactionsCount ?? 0) + (t.commentsCount ?? 0),
    })),
    startups,
  };
}

export async function sendWeeklyDigest(opts?: { dryRun?: boolean }) {
  const data = await buildDigest();
  const subs = await NewsletterSubscription.find({
    frequency: "weekly",
    unsubscribedAt: { $exists: false },
  })
    .limit(20_000)
    .lean<{ email?: string; name?: string; unsubscribeToken?: string }[]>();

  let sent = 0;
  let failed = 0;
  for (const s of subs) {
    if (!s.email) continue;
    const base = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
    const unsubUrl = `${base.replace(/\/+$/, "")}/api/newsletter/unsubscribe?email=${encodeURIComponent(
      s.email
    )}&t=${encodeURIComponent(s.unsubscribeToken ?? "")}`;
    const html = renderWeeklyDigestHtml(data, { firstName: s.name?.split(" ")[0], unsubUrl });
    if (opts?.dryRun) {
      sent += 1;
      continue;
    }
    const res = await sendEmail({
      to: s.email,
      subject: digestSubject(data),
      html,
    });
    if (res.ok) {
      sent += 1;
      await NewsletterSubscription.updateOne({ email: s.email }, { $set: { lastSentAt: new Date() } });
    } else {
      failed += 1;
    }
  }
  return { recipients: subs.length, sent, failed };
}

function digestSubject(d: DigestData): string {
  if (d.funding[0]) return `Dwindle weekly — ${d.funding[0].company} ${d.funding[0].amount}`;
  if (d.editorial) return `Dwindle weekly — ${d.editorial.title}`;
  return "Dwindle weekly — what happened in startups this week";
}
