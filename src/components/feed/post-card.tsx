"use client";
import { useState, useTransition } from "react";
import { Flame, Trophy, MessageCircle, Share2, Eye } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { ReportButton } from "@/components/community/report-button";
import type { FeedPostDTO } from "@/server/actions/posts";
import { toggleReaction } from "@/server/actions/posts";

export function PostCard({ post }: { post: FeedPostDTO }) {
  const [interested, setInterested] = useState(post.interested);
  const [backed, setBacked] = useState(post.backed);
  const [pending, start] = useTransition();

  const react = (kind: "interested" | "backed") => {
    start(async () => {
      try {
        const res = await toggleReaction({ postId: post.id, kind });
        if (kind === "interested") setInterested((v) => v + (res.active ? 1 : -1));
        else setBacked((v) => v + (res.active ? 1 : -1));
      } catch {
        // ignore
      }
    });
  };

  return (
    <Card className="overflow-hidden">
      <div className="p-5">
        <div className="flex items-start justify-between">
          <div className="flex items-start gap-3">
            <Avatar name={post.authorName} src={post.authorAvatarUrl} size="md" />
            <div>
              <div className="flex items-center gap-2">
                <span className="font-semibold">{post.authorName}</span>
                <Badge tone="primary">{post.authorRoleLabel}</Badge>
              </div>
              <div className="text-xs text-text-dim mt-0.5">
                {post.timeAgo}
                {post.authorSubtitle && <> · {post.authorSubtitle}</>}
              </div>
            </div>
          </div>
          <ReportButton targetType="post" targetId={post.id} label="" />

        </div>

        <p className="mt-4 text-[15px] leading-relaxed text-text whitespace-pre-wrap">
          {post.content}
        </p>

        {post.mediaUrl && (
          <a
            href={post.mediaUrl}
            target="_blank"
            rel="noreferrer"
            className="mt-4 rounded-xl overflow-hidden border border-border relative h-56 bg-gradient-to-br from-cyan-900/40 via-bg-elevated to-fuchsia-900/30 flex items-center justify-center"
          >
            <div className="absolute inset-0 bg-[radial-gradient(circle_at_30%_50%,rgba(34,211,238,0.25),transparent_60%),radial-gradient(circle_at_80%_60%,rgba(244,114,182,0.2),transparent_60%)]" />
            <div className="relative flex flex-col items-center gap-2 text-text">
              <div className="h-12 w-12 rounded-full bg-bg/40 backdrop-blur-sm flex items-center justify-center">
                <Eye size={20} />
              </div>
              <span className="font-mono text-xs tracking-widest text-text">
                {post.mediaCaption ?? "OPEN"}
              </span>
            </div>
          </a>
        )}
      </div>

      <div className="px-5 py-3 border-t border-border flex items-center justify-between text-sm">
        <div className="flex items-center gap-5 text-text-muted">
          <button
            onClick={() => react("interested")}
            disabled={pending}
            className="inline-flex items-center gap-1.5 hover:text-text disabled:opacity-60"
          >
            <Flame size={16} className="text-orange-400" /> Interested {interested}
          </button>
          <button
            onClick={() => react("backed")}
            disabled={pending}
            className="inline-flex items-center gap-1.5 hover:text-text disabled:opacity-60"
          >
            <Trophy size={16} className="text-primary" /> Backed {backed}
          </button>
          <span className="inline-flex items-center gap-1.5">
            <MessageCircle size={16} /> Comment ({post.comments})
          </span>
        </div>
        <button className="inline-flex items-center gap-1.5 text-text-muted hover:text-text">
          <Share2 size={16} /> Share
        </button>
      </div>
    </Card>
  );
}
