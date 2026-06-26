"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowUp,
  ArrowDown,
  Clock,
  Eye,
  Flame,
  MessageCircle,
  Send,
  Share2,
  Megaphone,
  Plus,
  Pin,
  Lock,
  Bell,
  BellOff,
  CheckCircle2,
  Edit3,
  ShieldCheck,
  Trash2,
  Search,
} from "lucide-react";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { VerifiedBadge } from "@/components/ui/verified";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { BOARDS, type BoardId } from "@/lib/boards";
import { ROLE_LABEL, type Role } from "@/lib/types";
import {
  addThreadComment,
  createThread,
  editThread,
  followThread,
  unfollowThread,
  listThreadComments,
  modLockThread,
  modPinThread,
  modRemoveThread,
  modRemoveComment,
  modUnlockThread,
  modUnpinThread,
  acceptAnswer,
  vote,
  voteComment,
  getPoll,
  votePoll,
} from "@/server/actions/threads";
import { useRealtimeChannel, useRealtimePresence } from "@/lib/realtime/use-channel";
import { ReportButton } from "@/components/community/report-button";

type ThreadDTO = {
  id: string;
  board: BoardId;
  kind: string;
  title: string;
  body: string;
  bodyHtml: string;
  bodyPreview: string;
  score: number;
  commentsCount: number;
  amaEndsIn: string | null;
  isAma: boolean;
  timeAgo: string;
  edited: boolean;
  locked: boolean;
  pinned: boolean;
  hasAcceptedAnswer: boolean;
  author: {
    id: string;
    name: string;
    avatarUrl?: string;
    role?: Role;
    verified: boolean;
  } | null;
};

type Sort = "hot" | "new" | "top";

type RoleFilter = "all" | "founder" | "investor" | "lawyer" | "ca";

export function CommunityShell({
  initialThreads,
  counts,
  board,
  sort,
  verifiedOnly,
  authorRole,
  hasAcceptedAnswer,
  q,
  currentUserId,
  isAdmin,
  boardMod,
}: {
  initialThreads: ThreadDTO[];
  counts: { id: string; count: number }[];
  board: BoardId | null;
  sort: Sort;
  verifiedOnly: boolean;
  authorRole: RoleFilter;
  hasAcceptedAnswer: boolean;
  q: string;
  currentUserId: string;
  isAdmin: boolean;
  boardMod: BoardId[];
}) {
  const router = useRouter();
  const [threads, setThreads] = useState(initialThreads);
  const [composing, setComposing] = useState(false);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [kind, setKind] = useState<"discussion" | "question" | "ama" | "poll">("discussion");
  const [amaEnds, setAmaEnds] = useState("");
  const [pollOptions, setPollOptions] = useState<string[]>(["", ""]);
  const [pollAllowMulti, setPollAllowMulti] = useState(false);
  const [pollCloses, setPollCloses] = useState("");
  const [pending, start] = useTransition();
  const [search, setSearch] = useState(q);
  const [composeErr, setComposeErr] = useState<string | null>(null);

  useEffect(() => {
    setThreads(initialThreads);
  }, [initialThreads]);

  const activeBoard = board;
  const activeSort = sort;
  const canModerate = (b: BoardId) => isAdmin || boardMod.includes(b);

  const apply = (next: Partial<{
    board: BoardId | null;
    sort: Sort;
    verifiedOnly: boolean;
    authorRole: RoleFilter;
    hasAcceptedAnswer: boolean;
    q: string;
  }>) => {
    const params = new URLSearchParams();
    const b = next.board === undefined ? activeBoard : next.board;
    const s = next.sort ?? activeSort;
    const v = next.verifiedOnly ?? verifiedOnly;
    const r = next.authorRole ?? authorRole;
    const aa = next.hasAcceptedAnswer ?? hasAcceptedAnswer;
    const sq = next.q ?? search;
    if (b) params.set("board", b);
    if (s && s !== "hot") params.set("sort", s);
    if (v) params.set("verified", "1");
    if (r && r !== "all") params.set("role", r);
    if (aa) params.set("answered", "1");
    if (sq) params.set("q", sq);
    const qs = params.toString();
    router.push(qs ? `/community?${qs}` : "/community");
  };

  const onVote = (t: ThreadDTO, dir: 1 | -1) => {
    setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, score: x.score + dir } : x)));
    start(async () => {
      try {
        await vote({ threadId: t.id, dir });
      } catch {
        setThreads((prev) => prev.map((x) => (x.id === t.id ? { ...x, score: x.score - dir } : x)));
      }
    });
  };

  const onScore = (threadId: string, delta: number) => {
    setThreads((prev) =>
      prev.map((x) => (x.id === threadId ? { ...x, score: x.score + delta } : x))
    );
  };

  const onCommentsAdded = (threadId: string, delta = 1) => {
    setThreads((prev) =>
      prev.map((x) => (x.id === threadId ? { ...x, commentsCount: x.commentsCount + delta } : x))
    );
  };

  const submitCompose = () => {
    if (!title.trim()) return;
    const b: BoardId = activeBoard ?? "fundraising";
    setComposeErr(null);
    const payload: Parameters<typeof createThread>[0] = {
      board: b,
      kind,
      title: title.trim(),
      body: body.trim() || undefined,
    };
    if (kind === "ama") {
      if (!amaEnds) {
        setComposeErr("AMA needs an end time.");
        return;
      }
      payload.amaEndsAt = new Date(amaEnds).toISOString();
    }
    if (kind === "poll") {
      const opts = pollOptions.map((o) => o.trim()).filter(Boolean);
      if (opts.length < 2) {
        setComposeErr("Polls need at least 2 options.");
        return;
      }
      if (!pollCloses) {
        setComposeErr("Polls need a close time.");
        return;
      }
      payload.poll = {
        options: opts.map((label) => ({ label })),
        closesAt: new Date(pollCloses).toISOString(),
        allowMulti: pollAllowMulti,
      };
    }
    start(async () => {
      try {
        const r = await createThread(payload);
        if (r.queued) {
          setComposeErr("Your post is being reviewed by moderators.");
          setTimeout(() => setComposeErr(null), 4000);
        }
        // Drop newly-queued threads from the optimistic list; they'll surface
        // once an admin approves.
        if (!r.queued) {
          setThreads((prev) => [
            {
              id: r.id,
              board: b,
              kind,
              title: title.trim(),
              body: body.trim(),
              bodyHtml: body.trim(),
              bodyPreview: body.trim().slice(0, 240),
              score: 0,
              commentsCount: 0,
              amaEndsIn: null,
              isAma: kind === "ama",
              timeAgo: "just now",
              edited: false,
              locked: false,
              pinned: false,
              hasAcceptedAnswer: false,
              author: null,
            },
            ...prev,
          ]);
        }
        setTitle("");
        setBody("");
        setAmaEnds("");
        setPollOptions(["", ""]);
        setPollCloses("");
        setKind("discussion");
        setComposing(false);
      } catch (e) {
        setComposeErr(e instanceof Error ? e.message : "Failed to post");
      }
    });
  };

  const countMap = new Map(counts.map((c) => [c.id, c.count]));
  const ama = threads.find((t) => t.isAma);

  return (
    <div className="px-6 py-6 max-w-7xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-[260px_1fr] gap-6">
        <aside>
          <div className="mb-6">
            <div className="font-mono text-[10px] tracking-widest uppercase text-text-dim">
              Ecosystem
            </div>
            <div className="font-display text-2xl font-semibold mt-1">Nexus Hub</div>
          </div>

          <div className="font-mono text-[10px] tracking-widest uppercase text-text-dim mb-3">
            Topic Boards
          </div>
          <ul className="space-y-1">
            <li>
              <button
                onClick={() => apply({ board: null })}
                className={
                  activeBoard === null
                    ? "w-full text-left flex items-center gap-3 px-3 h-11 rounded-lg bg-surface-2"
                    : "w-full text-left flex items-center gap-3 px-3 h-11 rounded-lg hover:bg-surface-2"
                }
              >
                <span className="text-sm flex-1">All boards</span>
                <span className="font-mono text-xs text-text-dim">
                  {Array.from(countMap.values()).reduce((a, b) => a + b, 0)}
                </span>
              </button>
            </li>
            {BOARDS.map(({ id, label, icon: Icon, live }) => {
              const isActive = activeBoard === id;
              return (
                <li key={id}>
                  <button
                    onClick={() => apply({ board: id })}
                    className={
                      isActive
                        ? "w-full text-left flex items-center gap-3 px-3 h-11 rounded-lg bg-surface-2"
                        : "w-full text-left flex items-center gap-3 px-3 h-11 rounded-lg hover:bg-surface-2"
                    }
                  >
                    <div className="h-8 w-8 rounded-lg bg-bg-elevated border border-border flex items-center justify-center text-text-muted">
                      <Icon size={14} />
                    </div>
                    <span className="text-sm flex-1">{label}</span>
                    <span className="font-mono text-xs text-text-dim">
                      {countMap.get(id) ?? 0}
                    </span>
                    {live && <span className="h-1.5 w-1.5 rounded-full bg-accent" />}
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="mt-6 space-y-3">
            <div className="font-mono text-[10px] tracking-widest uppercase text-text-dim">Filters</div>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={verifiedOnly}
                onChange={(e) => apply({ verifiedOnly: e.target.checked })}
                className="accent-accent"
              />
              <span>Verified authors only</span>
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={hasAcceptedAnswer}
                onChange={(e) => apply({ hasAcceptedAnswer: e.target.checked })}
                className="accent-accent"
              />
              <span>Has accepted answer</span>
            </label>
            <div>
              <label className="block text-xs text-text-muted mb-1">Author role</label>
              <select
                value={authorRole}
                onChange={(e) => apply({ authorRole: e.target.value as RoleFilter })}
                className="w-full h-9 rounded-lg bg-bg-elevated border border-border text-sm px-2 focus:outline-none focus:border-primary"
              >
                <option value="all">Any role</option>
                <option value="founder">Founder</option>
                <option value="investor">Investor</option>
                <option value="lawyer">Lawyer</option>
                <option value="ca">Accountant</option>
              </select>
            </div>
          </div>

          <div className="mt-6">
            <Button className="w-full" onClick={() => setComposing((v) => !v)}>
              <Plus size={14} /> {composing ? "Cancel" : "New thread"}
            </Button>
          </div>

          {composing && (
            <Card className="mt-3 p-3 space-y-2">
              <div className="flex gap-1">
                {(["discussion", "question", "ama", "poll"] as const).map((k) => (
                  <button
                    key={k}
                    onClick={() => setKind(k)}
                    className={
                      kind === k
                        ? "px-2 h-7 rounded-md text-xs bg-primary text-white capitalize"
                        : "px-2 h-7 rounded-md text-xs bg-surface-2 text-text-muted hover:text-text capitalize"
                    }
                  >
                    {k}
                  </button>
                ))}
              </div>
              <Input
                placeholder={`Title (in ${activeBoard ?? "fundraising"})`}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
              <Textarea
                placeholder="Body — markdown supported (*bold*, [link](url), `code`, > quote, # heading, - list)"
                value={body}
                onChange={(e) => setBody(e.target.value)}
                className="min-h-[120px]"
              />
              {kind === "ama" && (
                <Input
                  type="datetime-local"
                  value={amaEnds}
                  onChange={(e) => setAmaEnds(e.target.value)}
                  placeholder="AMA ends at"
                />
              )}
              {kind === "poll" && (
                <div className="space-y-2">
                  {pollOptions.map((opt, i) => (
                    <Input
                      key={i}
                      placeholder={`Option ${i + 1}`}
                      value={opt}
                      onChange={(e) => {
                        const next = [...pollOptions];
                        next[i] = e.target.value;
                        setPollOptions(next);
                      }}
                    />
                  ))}
                  <button
                    type="button"
                    className="text-xs text-text-muted hover:text-text"
                    onClick={() => setPollOptions((p) => (p.length < 8 ? [...p, ""] : p))}
                  >
                    + Add option
                  </button>
                  <Input
                    type="datetime-local"
                    value={pollCloses}
                    onChange={(e) => setPollCloses(e.target.value)}
                    placeholder="Poll closes at"
                  />
                  <label className="flex items-center gap-2 text-xs text-text-muted">
                    <input
                      type="checkbox"
                      checked={pollAllowMulti}
                      onChange={(e) => setPollAllowMulti(e.target.checked)}
                    />
                    Allow multiple selections
                  </label>
                </div>
              )}
              {composeErr && <p className="text-xs text-danger">{composeErr}</p>}
              <Button
                onClick={submitCompose}
                disabled={pending || !title.trim()}
                className="w-full"
              >
                {pending ? "Posting…" : "Post"}
              </Button>
            </Card>
          )}
        </aside>

        <div className="space-y-4 min-w-0">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-xl border border-border bg-surface p-1">
              {(["hot", "new", "top"] as Sort[]).map((s) => (
                <button
                  key={s}
                  onClick={() => apply({ sort: s })}
                  className={
                    activeSort === s
                      ? "h-9 px-4 rounded-lg bg-bg-elevated text-sm font-medium inline-flex items-center gap-1.5"
                      : "h-9 px-4 rounded-lg text-sm text-text-muted hover:text-text inline-flex items-center gap-1.5"
                  }
                >
                  {s === "hot" && <Flame size={13} />}
                  {s[0].toUpperCase() + s.slice(1)}
                </button>
              ))}
            </div>
            <form
              className="flex items-center gap-2 flex-1 max-w-md"
              onSubmit={(e) => {
                e.preventDefault();
                apply({ q: search });
              }}
            >
              <div className="relative flex-1">
                <Search
                  size={14}
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-text-dim"
                />
                <Input
                  className="pl-9"
                  placeholder="Search community"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Button type="submit" variant="outline" size="sm">
                Search
              </Button>
            </form>
          </div>

          {threads.length === 0 && (
            <Card className="p-10 text-center text-text-muted">
              No threads match. Try removing filters or start one.
            </Card>
          )}

          {threads.filter((t) => !t.isAma).map((t) => (
            <ThreadCard
              key={t.id}
              thread={t}
              currentUserId={currentUserId}
              canModerate={canModerate(t.board)}
              onVote={onVote}
              pending={pending}
              onScore={onScore}
              onCommentsAdded={onCommentsAdded}
            />
          ))}

          {ama && (
            <AMACard
              thread={ama}
              currentUserId={currentUserId}
              canModerate={canModerate(ama.board)}
              onVote={onVote}
              pending={pending}
              onScore={onScore}
              onCommentAdded={() => onCommentsAdded(ama.id)}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function VoteColumn({
  score,
  onUp,
  onDown,
  disabled,
  tone,
}: {
  score: string | number;
  onUp: () => void;
  onDown: () => void;
  disabled?: boolean;
  tone?: "primary";
}) {
  return (
    <div className="flex flex-col items-center gap-1 shrink-0">
      <button onClick={onUp} disabled={disabled} className="text-text-muted hover:text-accent">
        <ArrowUp size={16} />
      </button>
      <span className={tone === "primary" ? "font-mono text-sm text-primary" : "font-mono text-sm"}>
        {score}
      </span>
      <button onClick={onDown} disabled={disabled} className="text-text-muted hover:text-danger">
        <ArrowDown size={16} />
      </button>
    </div>
  );
}

function AuthorByline({ author }: { author: ThreadDTO["author"] }) {
  if (!author) return <span className="text-xs text-text-dim">by Member</span>;
  return (
    <span className="inline-flex items-center gap-1.5 text-xs text-text-dim">
      <span className="text-text-muted">by</span>
      <span className="font-medium text-text">{author.name}</span>
      {author.verified && <VerifiedBadge size={11} />}
      {author.role && (
        <Badge tone="accent" className="text-[10px] px-1.5 py-0">
          {ROLE_LABEL[author.role]}
        </Badge>
      )}
    </span>
  );
}

function ThreadCard({
  thread,
  currentUserId,
  canModerate,
  onVote,
  pending,
  onScore,
  onCommentsAdded,
}: {
  thread: ThreadDTO;
  currentUserId: string;
  canModerate: boolean;
  onVote: (t: ThreadDTO, dir: 1 | -1) => void;
  pending: boolean;
  onScore: (threadId: string, delta: number) => void;
  onCommentsAdded: (threadId: string, delta?: number) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [editing, setEditing] = useState(false);
  const [following, setFollowing] = useState(false);
  const [editTitle, setEditTitle] = useState(thread.title);
  const [editBody, setEditBody] = useState(thread.body);
  const [localPinned, setLocalPinned] = useState(thread.pinned);
  const [localLocked, setLocalLocked] = useState(thread.locked);
  const [removed, setRemoved] = useState(false);
  const [pendingMod, startMod] = useTransition();

  useRealtimeChannel(`thread-${thread.id}`, "score-changed", (raw) => {
    const data = raw as { threadId: string; delta: number };
    if (!data || typeof data.delta !== "number") return;
    onScore(thread.id, data.delta);
  });

  if (removed) return null;

  const isAuthor = thread.author?.id === currentUserId;
  // The action enforces the 15-minute edit window. We use timeAgo as a rough
  // visual hint for whether the edit will be silent vs. mark "(edited)".
  const canEditFreely = isAuthor && /s ago|m ago|just now/.test(thread.timeAgo);

  const saveEdit = () =>
    startMod(async () => {
      try {
        await editThread({ threadId: thread.id, title: editTitle, body: editBody });
        thread.title = editTitle;
        thread.body = editBody;
        if (!canEditFreely) thread.edited = true;
        setEditing(false);
      } catch {
        /* ignore */
      }
    });

  const togglePin = () =>
    startMod(async () => {
      try {
        if (localPinned) await modUnpinThread({ threadId: thread.id });
        else await modPinThread({ threadId: thread.id });
        setLocalPinned((v) => !v);
      } catch {
        /* ignore */
      }
    });

  const toggleLock = () =>
    startMod(async () => {
      try {
        if (localLocked) await modUnlockThread({ threadId: thread.id });
        else await modLockThread({ threadId: thread.id });
        setLocalLocked((v) => !v);
      } catch {
        /* ignore */
      }
    });

  const remove = () =>
    startMod(async () => {
      try {
        await modRemoveThread({ threadId: thread.id });
        setRemoved(true);
      } catch {
        /* ignore */
      }
    });

  const toggleFollow = () =>
    startMod(async () => {
      try {
        if (following) await unfollowThread({ threadId: thread.id });
        else await followThread({ threadId: thread.id });
        setFollowing((v) => !v);
      } catch {
        /* ignore */
      }
    });

  return (
    <Card className={`p-4 ${localPinned ? "border-accent/40" : ""}`}>
      <div className="flex gap-4">
        <VoteColumn
          score={thread.score}
          onUp={() => onVote(thread, 1)}
          onDown={() => onVote(thread, -1)}
          disabled={pending || localLocked}
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2 mb-1 flex-wrap">
            {localPinned && <Badge tone="accent" className="text-[10px] uppercase font-mono"><Pin size={10} /> Pinned</Badge>}
            {localLocked && <Badge tone="warning" className="text-[10px] uppercase font-mono"><Lock size={10} /> Locked</Badge>}
            <Badge tone="neutral" className="font-mono uppercase text-[10px]">
              {thread.kind}
            </Badge>
            {thread.hasAcceptedAnswer && (
              <Badge tone="accent" className="text-[10px] uppercase font-mono">
                <CheckCircle2 size={10} /> Answered
              </Badge>
            )}
            <span className="inline-flex items-center gap-1 text-xs text-text-dim">
              <Clock size={11} /> {thread.timeAgo} in {thread.board}
            </span>
            {thread.edited && <span className="text-[10px] text-text-dim">(edited)</span>}
          </div>

          {editing ? (
            <div className="space-y-2">
              <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} />
              <Textarea value={editBody} onChange={(e) => setEditBody(e.target.value)} />
              <div className="flex gap-2">
                <Button size="sm" onClick={saveEdit} disabled={pendingMod}>
                  Save
                </Button>
                <Button size="sm" variant="outline" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <>
              <h3 className="font-semibold leading-snug">{thread.title}</h3>
              {thread.bodyHtml && (
                <div
                  className="markdown-body mt-2"
                  dangerouslySetInnerHTML={{ __html: thread.bodyHtml }}
                />
              )}
            </>
          )}

          {thread.kind === "poll" && !editing && (
            <PollWidget threadId={thread.id} />
          )}

          <div className="mt-3 flex items-center justify-between flex-wrap gap-2">
            <AuthorByline author={thread.author} />
            <div className="flex items-center gap-3 text-xs text-text-muted">
              <button
                onClick={() => setExpanded((v) => !v)}
                className="inline-flex items-center gap-1 hover:text-text"
              >
                <MessageCircle size={12} /> {thread.commentsCount}
              </button>
              <button
                onClick={toggleFollow}
                disabled={pendingMod}
                className="inline-flex items-center gap-1 hover:text-text"
              >
                {following ? <BellOff size={12} /> : <Bell size={12} />}
                {following ? "Unfollow" : "Follow"}
              </button>
              {isAuthor && (
                <button
                  onClick={() => setEditing((v) => !v)}
                  className="inline-flex items-center gap-1 hover:text-text"
                >
                  <Edit3 size={12} /> Edit
                </button>
              )}
              <ReportButton targetType="post" targetId={thread.id} label="" />
              {canModerate && (
                <>
                  <button
                    onClick={togglePin}
                    disabled={pendingMod}
                    className="inline-flex items-center gap-1 hover:text-accent"
                  >
                    <Pin size={12} /> {localPinned ? "Unpin" : "Pin"}
                  </button>
                  <button
                    onClick={toggleLock}
                    disabled={pendingMod}
                    className="inline-flex items-center gap-1 hover:text-warning"
                  >
                    <Lock size={12} /> {localLocked ? "Unlock" : "Lock"}
                  </button>
                  <button
                    onClick={remove}
                    disabled={pendingMod}
                    className="inline-flex items-center gap-1 hover:text-danger"
                  >
                    <Trash2 size={12} /> Remove
                  </button>
                </>
              )}
            </div>
          </div>

          {expanded && (
            <CommentsPanel
              threadId={thread.id}
              currentUserId={currentUserId}
              locked={localLocked}
              isAuthor={isAuthor}
              canModerate={canModerate}
              onCommentsAdded={() => onCommentsAdded(thread.id)}
            />
          )}
        </div>
      </div>
    </Card>
  );
}

// ---- Polls ----------------------------------------------------------------

type PollDTO = {
  id: string;
  closesAt?: Date | string | null;
  closed: boolean;
  allowMulti: boolean;
  totalVotes: number;
  options: { id: string; label: string; votes: number; mine: boolean }[];
};

function PollWidget({ threadId }: { threadId: string }) {
  const [poll, setPoll] = useState<PollDTO | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    getPoll(threadId)
      .then((p) => {
        if (cancelled) return;
        if (!p) return;
        setPoll(p as PollDTO);
        setSelected(p.options.filter((o) => o.mine).map((o) => o.id));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [threadId]);

  useRealtimeChannel(`thread-${threadId}`, "poll-changed", (raw) => {
    const data = raw as {
      threadId: string;
      totalVotes: number;
      options: { id: string; votes: number }[];
    };
    if (!data?.options) return;
    setPoll((prev) => {
      if (!prev) return prev;
      const map = new Map(data.options.map((o) => [o.id, o.votes]));
      return {
        ...prev,
        totalVotes: data.totalVotes,
        options: prev.options.map((o) => ({ ...o, votes: map.get(o.id) ?? o.votes })),
      };
    });
  });

  if (!poll) return null;

  const submit = () => {
    if (!selected.length) return;
    start(async () => {
      try {
        await votePoll({ threadId, optionIds: selected });
        // Refresh to mark `mine` correctly and pick up new totals.
        const fresh = await getPoll(threadId);
        if (fresh) setPoll(fresh as PollDTO);
      } catch {
        /* ignore */
      }
    });
  };

  const toggle = (oid: string) => {
    if (poll.closed) return;
    if (poll.allowMulti) {
      setSelected((s) => (s.includes(oid) ? s.filter((x) => x !== oid) : [...s, oid]));
    } else {
      setSelected([oid]);
    }
  };

  return (
    <div className="mt-3 border-t border-border pt-3 space-y-2">
      {poll.options.map((o) => {
        const pct = poll.totalVotes ? Math.round((o.votes / poll.totalVotes) * 100) : 0;
        const isMine = poll.allowMulti ? selected.includes(o.id) : o.mine || selected.includes(o.id);
        return (
          <button
            key={o.id}
            onClick={() => toggle(o.id)}
            disabled={poll.closed}
            className={
              "w-full text-left rounded-lg border " +
              (isMine ? "border-primary" : "border-border") +
              " px-3 py-2 hover:border-primary/60 transition relative overflow-hidden"
            }
          >
            <div
              className="absolute inset-y-0 left-0 bg-primary/15"
              style={{ width: `${pct}%` }}
            />
            <div className="relative flex items-center justify-between text-sm">
              <span>{o.label}</span>
              <span className="font-mono text-xs text-text-muted">
                {o.votes} · {pct}%
              </span>
            </div>
          </button>
        );
      })}
      <div className="flex items-center justify-between text-xs text-text-dim">
        <span>
          {poll.totalVotes} {poll.totalVotes === 1 ? "vote" : "votes"}
          {poll.closed ? " · closed" : ""}
        </span>
        {!poll.closed && (
          <Button size="sm" onClick={submit} disabled={pending || !selected.length}>
            {pending ? "Saving…" : "Vote"}
          </Button>
        )}
      </div>
    </div>
  );
}

// ---- Threaded comments panel ---------------------------------------------

type CommentDTO = {
  id: string;
  parentId: string | null;
  depth: number;
  content: string;
  contentHtml: string;
  score: number;
  time: string;
  edited: boolean;
  isHost: boolean;
  isAccepted: boolean;
  author: {
    id: string;
    name: string;
    avatarUrl?: string;
    role?: Role;
    verified?: boolean;
  } | null;
};

function CommentsPanel({
  threadId,
  currentUserId,
  locked,
  isAuthor,
  canModerate,
  onCommentsAdded,
}: {
  threadId: string;
  currentUserId: string;
  locked: boolean;
  isAuthor: boolean;
  canModerate: boolean;
  onCommentsAdded: () => void;
}) {
  const [comments, setComments] = useState<CommentDTO[]>([]);
  const [draft, setDraft] = useState("");
  const [replyParent, setReplyParent] = useState<string | null>(null);
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listThreadComments({ threadId, limit: 200 })
      .then((rows) => {
        if (!cancelled) setComments(rows as CommentDTO[]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [threadId]);

  useRealtimeChannel(`presence-thread-${threadId}`, "thread-comment", (raw) => {
    const data = raw as CommentDTO & { id: string };
    if (!data?.id) return;
    setComments((prev) => (prev.some((c) => c.id === data.id) ? prev : [...prev, data]));
    onCommentsAdded();
  });

  const tree = useMemo(() => {
    const byParent = new Map<string | null, CommentDTO[]>();
    for (const c of comments) {
      const k = c.parentId ?? null;
      if (!byParent.has(k)) byParent.set(k, []);
      byParent.get(k)!.push(c);
    }
    return byParent;
  }, [comments]);

  const post = () => {
    const text = draft.trim();
    if (!text) return;
    setErr(null);
    start(async () => {
      try {
        await addThreadComment({
          threadId,
          content: text,
          parentId: replyParent ?? undefined,
        });
        setDraft("");
        setReplyParent(null);
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed to send");
      }
    });
  };

  const toggleCollapse = (id: string) =>
    setCollapsed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <div className="mt-4 border-t border-border pt-3 space-y-3">
      {locked ? (
        <p className="text-xs text-warning font-mono uppercase tracking-wide">
          <Lock size={11} className="inline" /> Comments locked
        </p>
      ) : (
        <div className="flex items-start gap-2">
          <Textarea
            value={replyParent ? draft : draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={replyParent ? "Write a reply…" : "Add a comment…"}
            className="min-h-16"
          />
          <div className="flex flex-col gap-1">
            <Button size="sm" onClick={post} disabled={pending || !draft.trim()}>
              <Send size={12} /> Post
            </Button>
            {replyParent && (
              <Button size="sm" variant="outline" onClick={() => setReplyParent(null)}>
                Cancel
              </Button>
            )}
          </div>
        </div>
      )}
      {err && <p className="text-xs text-danger">{err}</p>}

      {(tree.get(null) ?? []).map((c) => (
        <CommentNode
          key={c.id}
          node={c}
          tree={tree}
          collapsed={collapsed}
          onToggleCollapse={toggleCollapse}
          isAuthor={isAuthor}
          canModerate={canModerate}
          currentUserId={currentUserId}
          locked={locked}
          threadId={threadId}
          onReply={(id) => setReplyParent(id)}
        />
      ))}
    </div>
  );
}

function CommentNode({
  node,
  tree,
  collapsed,
  onToggleCollapse,
  isAuthor,
  canModerate,
  currentUserId,
  locked,
  threadId,
  onReply,
}: {
  node: CommentDTO;
  tree: Map<string | null, CommentDTO[]>;
  collapsed: Set<string>;
  onToggleCollapse: (id: string) => void;
  isAuthor: boolean;
  canModerate: boolean;
  currentUserId: string;
  locked: boolean;
  threadId: string;
  onReply: (parentId: string) => void;
}) {
  const children = tree.get(node.id) ?? [];
  const isCollapsed = collapsed.has(node.id);
  const [score, setScore] = useState(node.score);
  const [pending, start] = useTransition();
  const [accepted, setAccepted] = useState(node.isAccepted);
  const [removed, setRemoved] = useState(false);

  const onVote = (dir: 1 | -1) => {
    setScore((s) => s + dir);
    start(async () => {
      try {
        await voteComment({ commentId: node.id, dir });
      } catch {
        setScore((s) => s - dir);
      }
    });
  };

  const accept = () =>
    start(async () => {
      try {
        await acceptAnswer({ threadId, commentId: node.id });
        setAccepted(true);
      } catch {
        /* ignore */
      }
    });

  const remove = () =>
    start(async () => {
      try {
        await modRemoveComment({ commentId: node.id });
        setRemoved(true);
      } catch {
        /* ignore */
      }
    });

  if (removed) return null;

  return (
    <div className={`pl-${node.depth * 4}`} style={{ paddingLeft: node.depth * 16 }}>
      <div className="flex items-start gap-2">
        <Avatar
          name={node.author?.name ?? "Member"}
          src={node.author?.avatarUrl}
          size="sm"
        />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 text-xs text-text-dim flex-wrap">
            <span className="font-medium text-text">{node.author?.name ?? "Member"}</span>
            {node.author?.verified && <VerifiedBadge size={10} />}
            {node.author?.role && (
              <Badge tone="neutral" className="text-[10px] px-1 py-0">
                {ROLE_LABEL[node.author.role]}
              </Badge>
            )}
            {node.isHost && (
              <Badge tone="primary" className="text-[10px] px-1 py-0">
                Host
              </Badge>
            )}
            {accepted && (
              <Badge tone="accent" className="text-[10px] px-1 py-0">
                <CheckCircle2 size={10} /> Accepted
              </Badge>
            )}
            <span>· {node.time}</span>
            {node.edited && <span>(edited)</span>}
          </div>
          {!isCollapsed && (
            <div
              className="markdown-body mt-0.5"
              dangerouslySetInnerHTML={{ __html: node.contentHtml }}
            />
          )}
          <div className="mt-1 flex items-center gap-3 text-xs text-text-muted">
            <button
              onClick={() => onVote(1)}
              disabled={pending}
              className="inline-flex items-center gap-1 hover:text-accent"
            >
              <ArrowUp size={12} /> {score}
            </button>
            <button
              onClick={() => onVote(-1)}
              disabled={pending}
              className="inline-flex items-center gap-1 hover:text-danger"
            >
              <ArrowDown size={12} />
            </button>
            {!locked && node.depth < 2 && (
              <button onClick={() => onReply(node.id)} className="hover:text-text">
                Reply
              </button>
            )}
            {children.length > 0 && (
              <button
                onClick={() => onToggleCollapse(node.id)}
                className="hover:text-text"
              >
                {isCollapsed ? `[+] ${children.length}` : "[–]"}
              </button>
            )}
            {isAuthor && !accepted && (
              <button onClick={accept} disabled={pending} className="hover:text-accent">
                Accept
              </button>
            )}
            {canModerate && (
              <button
                onClick={remove}
                disabled={pending}
                className="hover:text-danger inline-flex items-center gap-1"
              >
                <Trash2 size={11} /> Remove
              </button>
            )}
            <ReportButton targetType="comment" targetId={node.id} label="" />
          </div>
        </div>
      </div>
      {!isCollapsed && children.length > 0 && (
        <div className="mt-2 space-y-2 border-l border-border pl-3 ml-3">
          {children.map((c) => (
            <CommentNode
              key={c.id}
              node={c}
              tree={tree}
              collapsed={collapsed}
              onToggleCollapse={onToggleCollapse}
              isAuthor={isAuthor}
              canModerate={canModerate}
              currentUserId={currentUserId}
              locked={locked}
              threadId={threadId}
              onReply={onReply}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ---- AMA card (top-of-feed live host Q&A) --------------------------------

function AMACard({
  thread,
  currentUserId,
  canModerate,
  onVote,
  pending,
  onScore,
  onCommentAdded,
}: {
  thread: ThreadDTO;
  currentUserId: string;
  canModerate: boolean;
  onVote: (t: ThreadDTO, dir: 1 | -1) => void;
  pending: boolean;
  onScore: (threadId: string, delta: number) => void;
  onCommentAdded: (threadId: string) => void;
}) {
  const [comments, setComments] = useState<CommentDTO[]>([]);
  const [watching, setWatching] = useState(0);
  const [draft, setDraft] = useState("");
  const [sending, startSend] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const isHost = thread.author?.id === currentUserId;

  useEffect(() => {
    let cancelled = false;
    listThreadComments({ threadId: thread.id, limit: 100 })
      .then((rows) => {
        if (!cancelled) setComments(rows as CommentDTO[]);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [thread.id]);

  useRealtimeChannel(`thread-${thread.id}`, "score-changed", (raw) => {
    const data = raw as { threadId: string; delta: number };
    if (data?.delta) onScore(thread.id, data.delta);
  });

  useRealtimeChannel(`presence-thread-${thread.id}`, "thread-comment", (raw) => {
    const data = raw as CommentDTO & { id: string };
    if (!data?.id) return;
    setComments((prev) => (prev.some((c) => c.id === data.id) ? prev : [...prev, data]));
    onCommentAdded(thread.id);
    requestAnimationFrame(() => {
      if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
    });
  });

  useRealtimePresence(`presence-thread-${thread.id}`, (members) => {
    setWatching(members.length);
  });

  const post = () => {
    const text = draft.trim();
    if (!text) return;
    setErr(null);
    setDraft("");
    startSend(async () => {
      try {
        await addThreadComment({ threadId: thread.id, content: text });
      } catch (e) {
        setDraft(text);
        setErr(
          e instanceof Error && e.message === "AMA_HOST_ONLY"
            ? "Only the host can post answers during the AMA window."
            : "Failed to send"
        );
      }
    });
  };

  return (
    <Card className="overflow-hidden border-primary/40">
      <div className="bg-primary text-white px-4 py-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-2 text-sm font-medium">
          <Megaphone size={14} /> AMA — LIVE NOW
        </span>
        <div className="flex items-center gap-3">
          <span className="inline-flex items-center gap-1 text-[10px] font-mono bg-white/15 px-2 py-0.5 rounded">
            <Eye size={10} /> {watching} watching
          </span>
          {thread.amaEndsIn && (
            <span className="text-[10px] font-mono bg-white/15 px-2 py-0.5 rounded">
              {thread.amaEndsIn}
            </span>
          )}
        </div>
      </div>
      <div className="p-4 flex gap-4">
        <VoteColumn
          score={thread.score}
          onUp={() => onVote(thread, 1)}
          onDown={() => onVote(thread, -1)}
          disabled={pending}
          tone="primary"
        />
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold leading-snug">{thread.title}</h3>
          {thread.author && (
            <div className="mt-2 flex items-start gap-3">
              <Avatar name={thread.author.name} src={thread.author.avatarUrl} size="md" />
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-medium">{thread.author.name}</span>
                  {thread.author.verified && <VerifiedBadge size={12} />}
                  {thread.author.role && (
                    <Badge tone="accent">{ROLE_LABEL[thread.author.role]}</Badge>
                  )}
                  <Badge tone="primary" className="text-[10px]">
                    <ShieldCheck size={10} /> Host
                  </Badge>
                </div>
                {thread.bodyHtml && (
                  <div
                    className="markdown-body mt-1 text-text-muted"
                    dangerouslySetInnerHTML={{ __html: thread.bodyHtml }}
                  />
                )}
              </div>
            </div>
          )}

          <div className="mt-3 flex items-center justify-between">
            <div className="flex items-center gap-3 text-sm text-text-muted">
              <span className="inline-flex items-center gap-1">
                <MessageCircle size={14} /> {thread.commentsCount} Comments
              </span>
              <button className="inline-flex items-center gap-1 hover:text-text">
                <Share2 size={14} /> Share
              </button>
              <ReportButton targetType="post" targetId={thread.id} label="" />
            </div>
          </div>

          <div className="mt-4 border-t border-border pt-3">
            <div ref={listRef} className="max-h-96 overflow-y-auto space-y-3 pr-1">
              {comments.length === 0 ? (
                <p className="text-xs text-text-dim font-mono">No questions yet — be first.</p>
              ) : (
                comments
                  .filter((c) => !c.parentId)
                  .map((c) => (
                    <div key={c.id} className="flex items-start gap-2">
                      <Avatar
                        name={c.author?.name ?? "Member"}
                        src={c.author?.avatarUrl}
                        size="sm"
                      />
                      <div className="flex-1 min-w-0">
                        <div className="text-xs text-text-dim flex items-center gap-1.5 flex-wrap">
                          <span className="font-medium text-text">{c.author?.name ?? "Member"}</span>
                          {c.author?.verified && <VerifiedBadge size={10} />}
                          {c.isHost && (
                            <Badge tone="primary" className="text-[10px] px-1 py-0">
                              Host
                            </Badge>
                          )}
                          <span>· {c.time}</span>
                        </div>
                        <div
                          className="markdown-body mt-0.5"
                          dangerouslySetInnerHTML={{ __html: c.contentHtml }}
                        />
                      </div>
                    </div>
                  ))
              )}
            </div>

            <div className="mt-3 flex items-center gap-2">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    post();
                  }
                }}
                placeholder={isHost ? "Answer a question…" : "Ask a question…"}
                className="flex-1 h-10 rounded-lg bg-bg-elevated border border-border px-3 text-sm placeholder:text-text-dim focus:outline-none focus:border-primary/60"
              />
              <Button size="sm" onClick={post} disabled={sending || !draft.trim()}>
                <Send size={12} /> {isHost ? "answer" : "ask"}
              </Button>
            </div>
            {err && <p className="text-xs text-danger mt-1">{err}</p>}
            {canModerate && (
              <p className="text-[10px] text-text-dim mt-2 font-mono uppercase">
                You moderate this board
              </p>
            )}
          </div>
        </div>
      </div>
    </Card>
  );
}
