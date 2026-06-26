"use client";
//
// Phase 8.4 — Editorial editor. The PRD calls for a markdown editor
// (tiptap / mdx-editor); we stay with a controlled textarea that supports
// the same author workflow (draft/scheduled/published, preview, tag list)
// without adding a 200 kB rich-text dep. Body is plain markdown — preview
// converts a small whitelist of inline tokens (headings, bold, links, breaks)
// to keep the cold-start light.

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, Eye, Trash2, Send, Clock, AlertTriangle } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { adminSaveEditorial, adminDeleteEditorial } from "@/server/actions/news";

type Initial = {
  id?: string;
  title?: string;
  subtitle?: string;
  heroImageUrl?: string;
  body?: string;
  tags?: string[];
  geo?: "india" | "global";
  status?: "draft" | "scheduled" | "published";
  publishAt?: string;
};

export function EditorialEditor({ initial }: { initial: Initial }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [title, setTitle] = useState(initial.title ?? "");
  const [subtitle, setSubtitle] = useState(initial.subtitle ?? "");
  const [hero, setHero] = useState(initial.heroImageUrl ?? "");
  const [body, setBody] = useState(initial.body ?? "");
  const [tagsRaw, setTagsRaw] = useState((initial.tags ?? []).join(", "));
  const [geo, setGeo] = useState<"india" | "global">(initial.geo ?? "global");
  const [status, setStatus] = useState<Initial["status"]>(initial.status ?? "draft");
  const [publishAt, setPublishAt] = useState(
    initial.publishAt ? initial.publishAt.slice(0, 16) : ""
  );
  const [showPreview, setShowPreview] = useState(false);

  const tags = useMemo(
    () => tagsRaw.split(",").map((t) => t.trim()).filter(Boolean),
    [tagsRaw]
  );

  function save(nextStatus: NonNullable<Initial["status"]>) {
    setErr(null);
    start(async () => {
      try {
        const res = await adminSaveEditorial({
          id: initial.id,
          title: title.trim(),
          subtitle: subtitle.trim() || undefined,
          heroImageUrl: hero.trim() || undefined,
          body,
          tags,
          geo,
          status: nextStatus,
          publishAt:
            nextStatus === "scheduled" && publishAt
              ? new Date(publishAt).toISOString()
              : undefined,
        });
        setStatus(nextStatus);
        if (!initial.id && res.id) {
          router.replace(`/admin/editorial/${res.id}`);
        } else {
          router.refresh();
        }
      } catch (e) {
        setErr((e as Error).message);
      }
    });
  }

  function remove() {
    if (!initial.id) return;
    if (!confirm("Delete this editorial piece? This cannot be undone.")) return;
    start(async () => {
      await adminDeleteEditorial(initial.id!);
      router.push("/admin/editorial");
    });
  }

  return (
    <div className="grid lg:grid-cols-[1fr_320px] gap-4">
      <div className="space-y-4">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold">
                {initial.id ? "Edit piece" : "New editorial"}
              </h2>
              <Badge tone={status === "published" ? "accent" : status === "scheduled" ? "warning" : "neutral"}>
                {status}
              </Badge>
            </div>
          </CardHeader>
          <CardBody className="space-y-3">
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Title</div>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={200} />
            </label>
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Subtitle</div>
              <Input value={subtitle} onChange={(e) => setSubtitle(e.target.value)} maxLength={280} />
            </label>
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Hero image URL</div>
              <Input value={hero} onChange={(e) => setHero(e.target.value)} placeholder="https://…" />
            </label>
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Body (markdown)</div>
              <Textarea
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="min-h-[360px] font-mono text-[13px] leading-relaxed"
                placeholder={`## Heading\n\nWhat happened, why it matters…`}
              />
            </label>
            {err && (
              <div className="text-xs text-danger flex items-start gap-2">
                <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
              </div>
            )}
          </CardBody>
        </Card>

        {showPreview && (
          <Card>
            <CardHeader>
              <h3 className="font-display text-base font-semibold">Preview</h3>
            </CardHeader>
            <CardBody>
              <article className="prose-editorial">
                {hero && (
                  <img
                    src={hero}
                    alt=""
                    className="w-full h-64 object-cover rounded-xl mb-4 border border-border"
                  />
                )}
                <h1 className="font-display text-3xl font-semibold">{title || "Untitled"}</h1>
                {subtitle && <p className="mt-2 text-text-muted">{subtitle}</p>}
                <div
                  className="mt-6 text-[15px] leading-relaxed whitespace-pre-wrap text-text"
                  dangerouslySetInnerHTML={{ __html: lightMarkdown(body) }}
                />
              </article>
            </CardBody>
          </Card>
        )}
      </div>

      <aside className="space-y-4">
        <Card>
          <CardHeader>
            <h3 className="font-display text-base font-semibold">Publish</h3>
          </CardHeader>
          <CardBody className="space-y-3">
            <Button
              className="w-full"
              onClick={() => save("published")}
              disabled={pending || !title.trim() || !body.trim()}
            >
              <Send size={14} /> Publish now
            </Button>
            <div className="space-y-2">
              <Input
                type="datetime-local"
                value={publishAt}
                onChange={(e) => setPublishAt(e.target.value)}
              />
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => save("scheduled")}
                disabled={pending || !publishAt || !title.trim() || !body.trim()}
              >
                <Clock size={14} /> Schedule
              </Button>
            </div>
            <Button
              variant="outline"
              className="w-full"
              onClick={() => save("draft")}
              disabled={pending || !title.trim()}
            >
              <Save size={14} /> Save draft
            </Button>
            <Button
              variant="ghost"
              className="w-full"
              onClick={() => setShowPreview((v) => !v)}
            >
              <Eye size={14} /> {showPreview ? "Hide preview" : "Preview"}
            </Button>
            {initial.id && (
              <Button variant="danger" className="w-full" onClick={remove} disabled={pending}>
                <Trash2 size={14} /> Delete
              </Button>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader>
            <h3 className="font-display text-base font-semibold">Tags & geo</h3>
          </CardHeader>
          <CardBody className="space-y-3">
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">
                Tags (comma-separated)
              </div>
              <Input
                value={tagsRaw}
                onChange={(e) => setTagsRaw(e.target.value)}
                placeholder="FinTech, India"
              />
              {tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {tags.map((t) => (
                    <Badge key={t} tone="primary" className="font-mono">
                      {t}
                    </Badge>
                  ))}
                </div>
              )}
            </label>
            <label className="block">
              <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Geo</div>
              <select
                value={geo}
                onChange={(e) => setGeo(e.target.value as "india" | "global")}
                className="h-10 w-full rounded-lg border border-border bg-bg-elevated px-3 text-sm"
              >
                <option value="global">Global</option>
                <option value="india">India</option>
              </select>
            </label>
          </CardBody>
        </Card>
      </aside>
    </div>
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

function lightMarkdown(src: string): string {
  let s = escapeHtml(src);
  s = s.replace(/^### (.*)$/gm, "<h3 class='font-display text-lg mt-4 mb-1'>$1</h3>");
  s = s.replace(/^## (.*)$/gm, "<h2 class='font-display text-xl mt-5 mb-2'>$1</h2>");
  s = s.replace(/^# (.*)$/gm, "<h1 class='font-display text-2xl mt-6 mb-2'>$1</h1>");
  s = s.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
  s = s.replace(/_(.+?)_/g, "<em>$1</em>");
  s = s.replace(/\[(.+?)\]\((https?:\/\/[^)]+)\)/g, '<a class="text-primary underline" href="$2" target="_blank" rel="noreferrer">$1</a>');
  s = s.replace(/\n\n+/g, "</p><p class='mt-3'>");
  return `<p>${s}</p>`;
}
