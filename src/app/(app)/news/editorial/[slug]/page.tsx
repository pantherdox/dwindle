import { notFound } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { getPublishedEditorial } from "@/server/actions/news";

export default async function PublicEditorialPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const piece = await getPublishedEditorial(slug);
  if (!piece) notFound();
  return (
    <article className="px-6 py-10 max-w-3xl mx-auto">
      <Badge tone="primary" className="font-mono uppercase tracking-widest text-[10px]">
        Editorial
      </Badge>
      <h1 className="mt-3 font-display text-4xl font-semibold leading-tight">{piece.title}</h1>
      {piece.subtitle && <p className="mt-3 text-text-muted text-lg">{piece.subtitle}</p>}
      <div className="mt-4 text-xs text-text-dim font-mono">
        {piece.authorName} · {piece.ago}
      </div>
      {piece.heroImageUrl && (
        <img
          src={piece.heroImageUrl}
          alt=""
          className="mt-6 w-full max-h-[480px] object-cover rounded-2xl border border-border"
        />
      )}
      <div
        className="mt-8 text-[15px] leading-relaxed text-text whitespace-pre-wrap"
        dangerouslySetInnerHTML={{ __html: renderMd(piece.body) }}
      />
      {piece.tags.length > 0 && (
        <div className="mt-8 flex flex-wrap gap-2">
          {piece.tags.map((t) => (
            <Badge key={t} tone="outline" className="font-mono">
              {t}
            </Badge>
          ))}
        </div>
      )}
    </article>
  );
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function renderMd(src: string): string {
  let s = escapeHtml(src);
  s = s.replace(/^### (.*)$/gm, "<h3 class='font-display text-lg mt-6 mb-2'>$1</h3>");
  s = s.replace(/^## (.*)$/gm, "<h2 class='font-display text-2xl mt-8 mb-3'>$1</h2>");
  s = s.replace(/^# (.*)$/gm, "<h1 class='font-display text-3xl mt-8 mb-3'>$1</h1>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/_(.+?)_/g, "<em>$1</em>");
  s = s.replace(
    /\[(.+?)\]\((https?:\/\/[^)]+)\)/g,
    '<a class="text-primary underline" href="$2" target="_blank" rel="noreferrer">$1</a>'
  );
  s = s.replace(/\n\n+/g, "</p><p class='mt-4'>");
  return `<p>${s}</p>`;
}
