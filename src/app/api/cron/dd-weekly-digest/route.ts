import { NextResponse, type NextRequest } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { Startup } from "@/models/Startup";
import { User } from "@/models/User";
import { DDViewLog } from "@/models/DDRoom";
import { sendEmail } from "@/server/email/send";
import { toId } from "@/server/actions/_util";

// Phase 5.5 — weekly digest. For every founder whose DD Room saw activity in
// the last 7d, email "N investors viewed X this week" with a per-doc rollup.
// Authenticated like the other cron jobs (bearer token or x-vercel-cron header).

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SECRET = process.env.MODERATION_CRON_SECRET ?? process.env.CRON_SECRET ?? null;

export async function GET(req: NextRequest) {
  const provided = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  const isVercelCron = req.headers.get("x-vercel-cron") === "1";
  if (SECRET && !isVercelCron && provided !== SECRET) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  await connectDB();

  const since = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  const rows = await DDViewLog.aggregate<{
    _id: { startup: unknown; document: unknown; kind: string };
    views: number;
    uniqueUsers: unknown[];
  }>([
    { $match: { createdAt: { $gte: since } } },
    {
      $group: {
        _id: { startup: "$startup", document: "$document", kind: "$kind" },
        views: { $sum: 1 },
        uniqueUsers: { $addToSet: "$user" },
      },
    },
  ]);

  // Group by startup → owner → email.
  const byStartup = new Map<string, { docs: Map<string, { views: number; users: Set<string>; downloads: number }> }>();
  for (const r of rows) {
    const sid = toId(r._id.startup);
    const did = toId(r._id.document);
    let bag = byStartup.get(sid);
    if (!bag) {
      bag = { docs: new Map() };
      byStartup.set(sid, bag);
    }
    let doc = bag.docs.get(did);
    if (!doc) {
      doc = { views: 0, users: new Set(), downloads: 0 };
      bag.docs.set(did, doc);
    }
    if (r._id.kind === "download") doc.downloads += r.views;
    else doc.views += r.views;
    for (const u of r.uniqueUsers) doc.users.add(toId(u));
  }

  let sent = 0;
  for (const [startupId, bag] of byStartup) {
    if (!mongoose.Types.ObjectId.isValid(startupId)) continue;
    const startup = await Startup.findById(startupId)
      .select("name owner")
      .lean<{ _id: unknown; name?: string; owner?: unknown }>();
    if (!startup?.owner) continue;
    const owner = await User.findById(toId(startup.owner))
      .select("email name")
      .lean<{ email?: string; name?: string }>();
    if (!owner?.email) continue;

    const docIds = Array.from(bag.docs.keys()).filter((d) => mongoose.Types.ObjectId.isValid(d));
    const docs = await mongoose.connection
      .collection("dddocuments")
      .find({ _id: { $in: docIds.map((d) => new mongoose.Types.ObjectId(d)) } })
      .project({ name: 1 })
      .toArray();
    const nameByDoc = new Map(docs.map((d) => [String(d._id), d.name ?? "Untitled"]));

    const totalUsers = new Set<string>();
    for (const d of bag.docs.values()) for (const u of d.users) totalUsers.add(u);

    const lines = Array.from(bag.docs.entries())
      .sort((a, b) => b[1].views - a[1].views)
      .slice(0, 10)
      .map(([id, d]) => {
        const name = nameByDoc.get(id) ?? "Document";
        return `<tr><td style="padding:6px 8px">${escapeHtml(name)}</td><td style="padding:6px 8px;font-family:monospace">${d.views} views</td><td style="padding:6px 8px;font-family:monospace">${d.downloads} downloads</td><td style="padding:6px 8px;font-family:monospace">${d.users.size} viewers</td></tr>`;
      })
      .join("");

    const html = `
      <div style="font-family:Inter,Helvetica,sans-serif;max-width:560px">
        <h2 style="margin:0 0 12px">DD Room — weekly digest for ${escapeHtml(startup.name ?? "your startup")}</h2>
        <p style="margin:0 0 16px;color:#444">${totalUsers.size} investor${totalUsers.size === 1 ? "" : "s"} viewed your DD Room this week.</p>
        <table cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse;border:1px solid #eee">
          <thead><tr style="background:#fafafa"><th style="text-align:left;padding:6px 8px">Document</th><th style="text-align:left;padding:6px 8px">Views</th><th style="text-align:left;padding:6px 8px">Downloads</th><th style="text-align:left;padding:6px 8px">Unique</th></tr></thead>
          <tbody>${lines}</tbody>
        </table>
        <p style="margin:16px 0 0"><a href="${escapeHtml(absUrl("/dd-room"))}">Open DD Room</a></p>
      </div>`;

    await sendEmail({
      to: owner.email,
      subject: `${totalUsers.size} investor${totalUsers.size === 1 ? "" : "s"} viewed your DD Room this week`,
      html,
    });
    sent += 1;
  }
  return NextResponse.json({ founders: byStartup.size, sent });
}

function absUrl(path: string): string {
  const base = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
  return `${base.replace(/\/+$/, "")}${path}`;
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
