import "server-only";

// Phase 8.5 — weekly digest HTML. We don't pull `@react-email/components`
// (heavy, slow cold-start in a serverless cron). Instead we render the same
// table-based, email-client-safe structure by hand, mirroring the React Email
// conventions (Section, Row, Container, divider) so the markup is portable if
// we swap renderers later.

export type DigestData = {
  funding: Array<{ company: string; amount: string; round: string }>;
  editorial: { title: string; subtitle: string; url: string; heroImageUrl?: string } | null;
  threads: Array<{ excerpt: string; author: string; reactions: number }>;
  startups: Array<{ name: string; tagline: string }>;
};

function esc(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function absUrl(path: string) {
  const base = process.env.NEXTAUTH_URL ?? "http://localhost:3000";
  if (path.startsWith("http")) return path;
  return `${base.replace(/\/+$/, "")}${path}`;
}

export function renderWeeklyDigestHtml(
  d: DigestData,
  opts: { firstName?: string; unsubUrl: string }
): string {
  const greeting = opts.firstName ? `Hi ${esc(opts.firstName)},` : "Hi,";
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Dwindle weekly</title>
</head>
<body style="margin:0;padding:0;background:#0a0e1a;color:#e5e7eb;font-family:Inter,Helvetica,Arial,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#0a0e1a;">
    <tr><td align="center" style="padding:32px 16px;">
      <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="background:#0e1326;border-radius:16px;overflow:hidden;border:1px solid #1f2540;">
        <tr><td style="padding:24px 28px;border-bottom:1px solid #1f2540;">
          <div style="font-family:'IBM Plex Mono',Menlo,monospace;font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#8b8fa6;">Dwindle · Weekly Brief</div>
          <div style="font-size:22px;font-weight:600;margin-top:4px;color:#fafafa;">${greeting}</div>
          <div style="font-size:14px;color:#a3a6bd;margin-top:6px;">Here's what shipped in startups this week.</div>
        </td></tr>

        ${section("This week in funding", fundingBlock(d.funding))}
        ${d.editorial ? section("Editorial", editorialBlock(d.editorial)) : ""}
        ${d.threads.length ? section("Threads worth reading", threadsBlock(d.threads)) : ""}
        ${d.startups.length ? section("Spotlight startups", startupBlock(d.startups)) : ""}

        <tr><td style="padding:20px 28px 28px;border-top:1px solid #1f2540;color:#6b6f87;font-size:11px;line-height:1.6;">
          You're getting this because you subscribed to the Dwindle weekly digest.<br/>
          <a href="${esc(opts.unsubUrl)}" style="color:#8b5cf6;text-decoration:underline;">Unsubscribe</a> ·
          <a href="${esc(absUrl("/settings/notifications"))}" style="color:#8b5cf6;text-decoration:underline;">Manage preferences</a>
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

function section(title: string, body: string) {
  return `
    <tr><td style="padding:24px 28px 8px;">
      <div style="font-family:'IBM Plex Mono',Menlo,monospace;font-size:10px;letter-spacing:2px;text-transform:uppercase;color:#8b8fa6;margin-bottom:10px;">${esc(title)}</div>
      ${body}
    </td></tr>`;
}

function fundingBlock(rows: DigestData["funding"]): string {
  if (!rows.length) return `<div style="color:#a3a6bd;font-size:13px;">No tracked rounds yet — we'll be back next week.</div>`;
  return `<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
    ${rows
      .map(
        (r, i) => `<tr>
        <td style="padding:8px 0;border-top:${i === 0 ? "none" : "1px solid #1f2540"};">
          <span style="display:inline-block;width:28px;font-family:'IBM Plex Mono',Menlo,monospace;color:#6b6f87;font-size:12px;">#${String(i + 1).padStart(2, "0")}</span>
          <strong style="color:#fafafa;">${esc(r.company)}</strong>
          <span style="color:#8b8fa6;font-size:12px;">${esc(r.round)}</span>
        </td>
        <td align="right" style="padding:8px 0;border-top:${i === 0 ? "none" : "1px solid #1f2540"};font-family:'IBM Plex Mono',Menlo,monospace;color:#10b981;">${esc(r.amount)}</td>
      </tr>`
      )
      .join("")}
  </table>`;
}

function editorialBlock(e: NonNullable<DigestData["editorial"]>): string {
  return `<a href="${esc(absUrl(e.url))}" style="text-decoration:none;color:inherit;display:block;">
    ${e.heroImageUrl ? `<img src="${esc(e.heroImageUrl)}" width="100%" style="display:block;border-radius:10px;margin-bottom:12px;" />` : ""}
    <div style="font-size:18px;font-weight:600;color:#fafafa;margin-bottom:4px;">${esc(e.title)}</div>
    ${e.subtitle ? `<div style="font-size:14px;color:#a3a6bd;">${esc(e.subtitle)}</div>` : ""}
    <div style="margin-top:8px;color:#8b5cf6;font-size:13px;">Read the insight →</div>
  </a>`;
}

function threadsBlock(rows: DigestData["threads"]): string {
  return rows
    .map(
      (r) => `<div style="padding:10px 0;border-top:1px solid #1f2540;">
      <div style="font-size:13px;color:#e5e7eb;">${esc(r.excerpt)}…</div>
      <div style="font-size:11px;color:#6b6f87;margin-top:4px;">${esc(r.author)} · ${r.reactions} reactions</div>
    </div>`
    )
    .join("");
}

function startupBlock(rows: DigestData["startups"]): string {
  return rows
    .map(
      (r) => `<div style="padding:10px 0;border-top:1px solid #1f2540;">
      <div style="font-weight:600;color:#fafafa;">${esc(r.name)}</div>
      <div style="font-size:12px;color:#a3a6bd;margin-top:2px;">${esc(r.tagline)}</div>
    </div>`
    )
    .join("");
}
