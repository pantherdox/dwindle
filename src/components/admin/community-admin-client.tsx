"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { BOARDS, type BoardId } from "@/lib/boards";
import {
  resolveQueueItem,
  adminPromoteBoardMod,
  adminDemoteBoardMod,
  adminCreateAutoRule,
  adminDeleteAutoRule,
} from "@/server/actions/threads";

type Tab = "queue" | "mods" | "rules" | "log";

type QueueData = {
  threads: { id: string; board: string; title: string; bodyPreview: string; author: { id: string; name: string; role?: string } | null; createdAt?: Date }[];
  comments: { id: string; threadId: string; threadTitle: string; board: string; content: string; author: { id: string; name: string; role?: string } | null; createdAt?: Date }[];
};
type Rule = {
  id: string;
  pattern: string;
  flags: string;
  action: string;
  note: string;
  enabled: boolean;
  createdAt?: string;
};
type Mod = { board: string; user: { id: string; name: string; email: string; role?: string } | null };
type LogRow = {
  id: string;
  board: string;
  action: string;
  targetType: string;
  targetId: string;
  reason: string;
  actor: { id: string; name: string } | null;
  createdAt: string;
};

export function CommunityAdminClient({
  board,
  tab,
  queue,
  rules,
  mods,
  log,
}: {
  board: BoardId | null;
  tab: Tab;
  queue: QueueData;
  rules: Rule[];
  mods: Mod[];
  log: LogRow[];
}) {
  const router = useRouter();
  const setParam = (key: string, value: string | null) => {
    const params = new URLSearchParams();
    if (board) params.set("board", board);
    params.set("tab", tab);
    if (value === null) params.delete(key);
    else params.set(key, value);
    router.push(`/admin/community?${params.toString()}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex items-center gap-2 flex-wrap">
        <span className="text-xs font-mono uppercase text-text-dim">Board</span>
        <select
          value={board ?? ""}
          onChange={(e) => {
            const v = e.target.value;
            const params = new URLSearchParams({ tab });
            if (v) params.set("board", v);
            router.push(`/admin/community?${params.toString()}`);
          }}
          className="h-8 rounded-md bg-bg-elevated border border-border text-sm px-2"
        >
          <option value="">All boards</option>
          {BOARDS.map((b) => (
            <option key={b.id} value={b.id}>
              {b.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex gap-1 border-b border-border">
        {(["queue", "mods", "rules", "log"] as Tab[]).map((t) => (
          <Link
            key={t}
            href={`/admin/community?${new URLSearchParams({
              ...(board ? { board } : {}),
              tab: t,
            }).toString()}`}
            className={
              "px-3 h-9 inline-flex items-center text-sm border-b-2 -mb-px " +
              (tab === t
                ? "text-text border-primary"
                : "text-text-muted hover:text-text border-transparent")
            }
          >
            {t === "queue" && "Mod queue"}
            {t === "mods" && "Board moderators"}
            {t === "rules" && "Auto-rules"}
            {t === "log" && "Moderation log"}
          </Link>
        ))}
      </div>

      {tab === "queue" && <QueueView queue={queue} />}
      {tab === "mods" && <ModsView board={board} mods={mods} />}
      {tab === "rules" && <RulesView board={board} rules={rules} />}
      {tab === "log" && <LogView rows={log} />}
    </div>
  );
}

function QueueView({ queue }: { queue: QueueData }) {
  const [pending, start] = useTransition();
  const router = useRouter();

  const act = (
    targetType: "thread" | "comment",
    targetId: string,
    decision: "approve" | "reject"
  ) =>
    start(async () => {
      try {
        await resolveQueueItem({ targetType, targetId, decision });
        router.refresh();
      } catch {
        /* ignore */
      }
    });

  if (!queue.threads.length && !queue.comments.length) {
    return (
      <Card>
        <CardBody className="text-sm text-text-muted">
          Queue empty — nothing to review.
        </CardBody>
      </Card>
    );
  }

  return (
    <div className="space-y-3">
      {queue.threads.map((t) => (
        <Card key={t.id}>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs">
              <Badge tone="warning">thread</Badge>
              <Badge tone="neutral">{t.board}</Badge>
              {t.author && <span className="text-text-dim">{t.author.name}</span>}
            </div>
          </CardHeader>
          <CardBody className="space-y-2">
            <p className="font-medium">{t.title}</p>
            <p className="text-xs text-text-muted">{t.bodyPreview}</p>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => act("thread", t.id, "approve")}
                disabled={pending}
              >
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => act("thread", t.id, "reject")}
                disabled={pending}
              >
                Reject
              </Button>
            </div>
          </CardBody>
        </Card>
      ))}
      {queue.comments.map((c) => (
        <Card key={c.id}>
          <CardHeader className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-xs">
              <Badge tone="warning">comment</Badge>
              <Badge tone="neutral">{c.board}</Badge>
              {c.author && <span className="text-text-dim">{c.author.name}</span>}
            </div>
          </CardHeader>
          <CardBody className="space-y-2">
            <p className="text-xs text-text-muted">
              on thread: <span className="text-text">{c.threadTitle}</span>
            </p>
            <p className="text-sm whitespace-pre-wrap">{c.content}</p>
            <div className="flex gap-2">
              <Button size="sm" onClick={() => act("comment", c.id, "approve")} disabled={pending}>
                Approve
              </Button>
              <Button
                size="sm"
                variant="danger"
                onClick={() => act("comment", c.id, "reject")}
                disabled={pending}
              >
                Reject
              </Button>
            </div>
          </CardBody>
        </Card>
      ))}
    </div>
  );
}

function ModsView({ board, mods }: { board: BoardId | null; mods: Mod[] }) {
  const [userId, setUserId] = useState("");
  const [selectedBoard, setSelectedBoard] = useState<BoardId>(board ?? "fundraising");
  const [pending, start] = useTransition();
  const router = useRouter();
  const filtered = board ? mods.filter((m) => m.board === board) : mods;

  const promote = () =>
    start(async () => {
      try {
        await adminPromoteBoardMod({ board: selectedBoard, userId });
        setUserId("");
        router.refresh();
      } catch {
        /* ignore */
      }
    });

  const demote = (b: string, uid: string) =>
    start(async () => {
      try {
        await adminDemoteBoardMod({ board: b as BoardId, userId: uid });
        router.refresh();
      } catch {
        /* ignore */
      }
    });

  return (
    <div className="space-y-4">
      <Card>
        <CardBody className="flex flex-wrap items-end gap-2">
          <div>
            <label className="block text-xs text-text-muted mb-1">Board</label>
            <select
              value={selectedBoard}
              onChange={(e) => setSelectedBoard(e.target.value as BoardId)}
              className="h-9 rounded-md bg-bg-elevated border border-border text-sm px-2"
            >
              {BOARDS.map((b) => (
                <option key={b.id} value={b.id}>
                  {b.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex-1 min-w-[200px]">
            <label className="block text-xs text-text-muted mb-1">User ID</label>
            <Input value={userId} onChange={(e) => setUserId(e.target.value)} placeholder="Mongo _id" />
          </div>
          <Button onClick={promote} disabled={pending || !userId.trim()}>
            Promote
          </Button>
        </CardBody>
      </Card>
      <div className="grid sm:grid-cols-2 gap-3">
        {filtered.length === 0 && (
          <Card>
            <CardBody className="text-sm text-text-muted">No moderators set.</CardBody>
          </Card>
        )}
        {filtered.map((m) => (
          <Card key={`${m.board}:${m.user?.id}`}>
            <CardBody className="flex items-center justify-between">
              <div>
                <Badge tone="primary">{m.board}</Badge>
                <p className="mt-2 font-medium">{m.user?.name ?? "—"}</p>
                <p className="text-xs text-text-muted">{m.user?.email}</p>
              </div>
              {m.user && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => demote(m.board, m.user!.id)}
                  disabled={pending}
                >
                  Demote
                </Button>
              )}
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}

function RulesView({ board, rules }: { board: BoardId | null; rules: Rule[] }) {
  const [pattern, setPattern] = useState("");
  const [flags, setFlags] = useState("i");
  const [note, setNote] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  if (!board) {
    return (
      <Card>
        <CardBody className="text-sm text-text-muted">
          Pick a board above to edit its auto-rules.
        </CardBody>
      </Card>
    );
  }

  const create = () => {
    if (!pattern.trim()) return;
    setErr(null);
    start(async () => {
      try {
        await adminCreateAutoRule({
          board,
          pattern: pattern.trim(),
          flags: flags || "i",
          note: note.trim() || undefined,
        });
        setPattern("");
        setNote("");
        router.refresh();
      } catch (e) {
        setErr(e instanceof Error ? e.message : "Failed");
      }
    });
  };

  const remove = (id: string) =>
    start(async () => {
      try {
        await adminDeleteAutoRule({ id });
        router.refresh();
      } catch {
        /* ignore */
      }
    });

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <h3 className="font-semibold">Add rule for {board}</h3>
          <p className="text-xs text-text-muted mt-1">
            Any new thread or comment matching this pattern (against title + body) routes to the mod queue.
          </p>
        </CardHeader>
        <CardBody className="space-y-2">
          <Input value={pattern} onChange={(e) => setPattern(e.target.value)} placeholder="e.g. \\b(crypto|airdrop)\\b" />
          <div className="flex gap-2">
            <Input value={flags} onChange={(e) => setFlags(e.target.value)} placeholder="i" className="w-24" />
            <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this rule exists" />
          </div>
          {err && <p className="text-xs text-danger">{err}</p>}
          <Button onClick={create} disabled={pending || !pattern.trim()}>
            Add rule
          </Button>
        </CardBody>
      </Card>
      <div className="grid gap-3">
        {rules.length === 0 && (
          <Card>
            <CardBody className="text-sm text-text-muted">No rules configured.</CardBody>
          </Card>
        )}
        {rules.map((r) => (
          <Card key={r.id}>
            <CardBody className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <code className="font-mono text-sm break-all">/{r.pattern}/{r.flags}</code>
                {r.note && <p className="text-xs text-text-muted mt-1">{r.note}</p>}
              </div>
              <Button size="sm" variant="danger" onClick={() => remove(r.id)} disabled={pending}>
                Delete
              </Button>
            </CardBody>
          </Card>
        ))}
      </div>
    </div>
  );
}

function LogView({ rows }: { rows: LogRow[] }) {
  if (!rows.length) {
    return (
      <Card>
        <CardBody className="text-sm text-text-muted">No moderation actions yet.</CardBody>
      </Card>
    );
  }
  return (
    <Card>
      <CardBody className="divide-y divide-border">
        {rows.map((r) => (
          <div key={r.id} className="py-2 flex flex-wrap items-center gap-2 text-sm">
            <Badge tone="neutral">{r.action}</Badge>
            <span className="text-text-muted">{r.targetType}</span>
            <code className="font-mono text-xs text-text-dim">{r.targetId.slice(-8)}</code>
            {r.board && <Badge tone="outline">{r.board}</Badge>}
            <span className="text-xs text-text-dim ml-auto">{r.actor?.name ?? "—"} · {new Date(r.createdAt).toLocaleString()}</span>
            {r.reason && <p className="basis-full text-xs text-text-muted mt-1">{r.reason}</p>}
          </div>
        ))}
      </CardBody>
    </Card>
  );
}
