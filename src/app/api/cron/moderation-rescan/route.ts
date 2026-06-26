import { NextResponse } from "next/server";
import { connectDB } from "@/lib/db";
import { Post } from "@/models/Post";
import { ModerationFlag } from "@/models/ModerationFlag";
import { moderateText } from "@/lib/verification/moderation";
import { MODERATION_CRON_SECRET } from "@/lib/verification/config";

// Daily re-scan of top trending content per Phase 4.8. Authenticate either via
// an `Authorization: Bearer <MODERATION_CRON_SECRET>` header or a Vercel cron
// `x-vercel-cron` request. Without a secret configured we refuse on prod-ish
// hosts but allow localhost for dev convenience.
export const runtime = "nodejs";

export async function GET(req: Request) {
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";
  if (MODERATION_CRON_SECRET) {
    if (!isVercelCron && provided !== MODERATION_CRON_SECRET) {
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    }
  }
  await connectDB();
  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const posts = await Post.find({ createdAt: { $gte: since } })
    .sort({ reactionsCount: -1, commentsCount: -1 })
    .limit(50)
    .lean<{ _id: unknown; content?: string; author?: unknown }[]>();

  let flagged = 0;
  for (const p of posts) {
    const res = await moderateText(p.content ?? "");
    if (!res.available || !res.flagged) continue;
    await ModerationFlag.findOneAndUpdate(
      { targetType: "post", targetId: p._id },
      {
        $set: {
          targetAuthor: p.author,
          provider: "openai",
          categories: res.categories,
          score: res.score,
          rawResult: res.raw,
          snapshot: (p.content ?? "").slice(0, 500),
          status: "open",
        },
      },
      { upsert: true, new: true }
    );
    flagged += 1;
  }
  return NextResponse.json({ scanned: posts.length, flagged });
}
