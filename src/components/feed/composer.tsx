"use client";
import { useState, useTransition } from "react";
import { Image as ImageIcon, FileText, BarChart3 } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { createPost } from "@/server/actions/posts";

export function FeedComposer({ user }: { user: { name: string; avatarUrl?: string } }) {
  const [content, setContent] = useState("");
  const [mediaUrl, setMediaUrl] = useState("");
  const [showMedia, setShowMedia] = useState(false);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  const submit = () => {
    if (!content.trim()) return;
    setErr(null);
    start(async () => {
      try {
        const hashtags = Array.from(content.matchAll(/#(\w+)/g)).map((m) => m[1].toLowerCase());
        await createPost({
          content: content.trim(),
          mediaUrl: mediaUrl.trim() || undefined,
          hashtags,
        });
        setContent("");
        setMediaUrl("");
        setShowMedia(false);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Could not post");
      }
    });
  };

  return (
    <Card className="p-4">
      <div className="flex items-center gap-3">
        <Avatar name={user.name} src={user.avatarUrl} size="md" />
        <input
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
          }}
          placeholder="Share an update, idea, or milestone…"
          className="flex-1 h-12 rounded-xl bg-bg-elevated border border-border px-4 text-sm placeholder:text-text-dim focus:outline-none focus:border-primary/60"
        />
      </div>
      {showMedia && (
        <input
          value={mediaUrl}
          onChange={(e) => setMediaUrl(e.target.value)}
          placeholder="Media URL (deck, image, video)"
          className="mt-3 w-full h-10 rounded-xl bg-bg-elevated border border-border px-4 text-sm placeholder:text-text-dim focus:outline-none focus:border-primary/60"
        />
      )}
      {err && <p className="mt-2 text-xs text-danger">{err}</p>}
      <div className="mt-3 pt-3 border-t border-border flex items-center justify-between">
        <div className="flex items-center gap-1 text-text-muted">
          <button
            type="button"
            onClick={() => setShowMedia((v) => !v)}
            className="h-9 w-9 rounded-lg hover:bg-surface-2 inline-flex items-center justify-center"
            aria-label="Attach media"
          >
            <ImageIcon size={18} />
          </button>
          <button
            type="button"
            onClick={() => setShowMedia((v) => !v)}
            className="h-9 w-9 rounded-lg hover:bg-surface-2 inline-flex items-center justify-center"
            aria-label="Attach document"
          >
            <FileText size={18} />
          </button>
          <button
            type="button"
            className="h-9 w-9 rounded-lg hover:bg-surface-2 inline-flex items-center justify-center"
            aria-label="Insert metric"
          >
            <BarChart3 size={18} />
          </button>
        </div>
        <Button
          size="md"
          className="rounded-full px-6"
          onClick={submit}
          disabled={pending || !content.trim()}
        >
          {pending ? "Posting…" : "Post"}
        </Button>
      </div>
    </Card>
  );
}
