// Minimal, safe markdown → HTML renderer used by community threads & comments.
//
// We don't pull in `react-markdown` + `rehype-sanitize` because the supported
// surface is tiny (bold, italics, code, links, blockquotes, headings 1–3,
// unordered lists, line breaks) and a 60-line escape-first pass is auditable.
// Anything the regex pass doesn't recognise gets HTML-escaped, so injection
// is contained by construction.

const ESC: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ESC[c]);
}

function renderInline(raw: string) {
  let s = escapeHtml(raw);

  // Inline code first so other patterns don't eat its contents.
  s = s.replace(/`([^`\n]+)`/g, (_, code) => `<code>${code}</code>`);

  // Bold then italics (order matters).
  s = s.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");

  // Auto-link http(s) URLs and explicit markdown links. We only allow http/https.
  s = s.replace(
    /\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g,
    (_, text, href) =>
      `<a href="${href}" target="_blank" rel="noopener noreferrer nofollow">${text}</a>`
  );
  s = s.replace(
    /(^|[^"=])(https?:\/\/[^\s<]+)/g,
    (_, pre, href) =>
      `${pre}<a href="${href}" target="_blank" rel="noopener noreferrer nofollow">${href}</a>`
  );

  // @-mentions render as a styled span. The server action does the lookup; here
  // we just bold them so they're visually distinct.
  s = s.replace(/(^|\s)@([a-zA-Z0-9_.-]{2,40})/g, '$1<span class="mention">@$2</span>');

  return s;
}

export function renderMarkdown(input: string): string {
  if (!input) return "";
  const lines = input.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let i = 0;
  let inList = false;
  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };

  while (i < lines.length) {
    const line = lines[i];
    if (/^\s*$/.test(line)) {
      closeList();
      i++;
      continue;
    }

    // Block: ```...```
    const fence = /^```/.exec(line);
    if (fence) {
      closeList();
      const buf: string[] = [];
      i++;
      while (i < lines.length && !/^```/.test(lines[i])) buf.push(lines[i++]);
      i++; // skip closing fence
      out.push(`<pre><code>${escapeHtml(buf.join("\n"))}</code></pre>`);
      continue;
    }

    // Headings (#, ##, ###).
    const h = /^(#{1,3})\s+(.*)$/.exec(line);
    if (h) {
      closeList();
      const lvl = h[1].length;
      out.push(`<h${lvl}>${renderInline(h[2])}</h${lvl}>`);
      i++;
      continue;
    }

    // Blockquote.
    if (/^>\s?/.test(line)) {
      closeList();
      const buf: string[] = [];
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        buf.push(lines[i].replace(/^>\s?/, ""));
        i++;
      }
      out.push(`<blockquote>${renderInline(buf.join(" "))}</blockquote>`);
      continue;
    }

    // Unordered list.
    if (/^\s*[-*]\s+/.test(line)) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${renderInline(line.replace(/^\s*[-*]\s+/, ""))}</li>`);
      i++;
      continue;
    }

    // Paragraph.
    closeList();
    const buf: string[] = [line];
    i++;
    while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^[-*>#`]/.test(lines[i])) {
      buf.push(lines[i++]);
    }
    out.push(`<p>${renderInline(buf.join(" "))}</p>`);
  }
  closeList();
  return out.join("\n");
}

// Strip all markdown, returning a plain-text preview suitable for previews,
// search snippets and notification bodies. Length-capped.
export function stripMarkdown(input: string, max = 280): string {
  const flat = input
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*\]\([^)]+\)/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/[*_~>#-]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? flat.slice(0, max - 1) + "…" : flat;
}

// Extract @-mention usernames from raw markdown. The server action looks each
// one up; non-existent ones get silently dropped (per acceptance: no leak of
// valid usernames).
export function extractMentions(input: string): string[] {
  const out = new Set<string>();
  const re = /(?:^|\s)@([a-zA-Z0-9_.-]{2,40})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input)) !== null) out.add(m[1]);
  return Array.from(out);
}
