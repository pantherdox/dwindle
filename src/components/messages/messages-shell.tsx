"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { Search, Paperclip, Send, Lock, FileText, Download, CheckCheck, UserPlus, Briefcase } from "lucide-react";
import Link from "next/link";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { VerifiedBadge } from "@/components/ui/verified";
import { ReportButton } from "@/components/community/report-button";
import {
  acceptRequest,
  declineRequest,
  getMessages,
  markMessageRead,
  sendMessage,
} from "@/server/actions/messages";
import { useRealtimeChannel, useRealtimePresence, emitClientEvent } from "@/lib/realtime/use-channel";

type ConversationDTO = {
  id: string;
  isGroup: boolean;
  title?: string;
  requestPending: boolean;
  requestFrom: string | null;
  lastMessage: string;
  time: string;
  kind?: "direct" | "booking";
  bookingId?: string | null;
  participant: {
    id: string;
    name: string;
    avatarUrl?: string;
    verified: boolean;
    role?: string;
  } | null;
};

type MessageDTO = {
  id: string;
  fromId: string;
  fromName: string;
  content: string;
  attachment?: { name: string; size: number; url: string };
  time: string;
  read: boolean;
};

type Thread = {
  conversation: { id: string; requestPending: boolean; requestFrom: string | null };
  messages: MessageDTO[];
};

type IncomingMessage = {
  id: string;
  conversationId: string;
  fromId: string;
  fromName: string;
  content: string;
  attachment?: { name: string; size: number; url: string };
  createdAt: string | Date;
};

type ReadReceipt = { messageId: string; userId: string };
type TypingEvent = { userId: string; userName: string };

export function MessagesShell({
  meId,
  conversations,
  initialActiveId,
  initialMessages,
}: {
  meId: string;
  conversations: ConversationDTO[];
  initialActiveId: string | null;
  initialMessages: Thread | null;
}) {
  const [activeId, setActiveId] = useState<string | null>(initialActiveId);
  const [thread, setThread] = useState<Thread | null>(initialMessages);
  const [draft, setDraft] = useState("");
  const [pending, start] = useTransition();
  const [query, setQuery] = useState("");
  const [typingNames, setTypingNames] = useState<string[]>([]);
  const [onlineIds, setOnlineIds] = useState<Set<string>>(() => new Set());
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const lastTypingSent = useRef(0);
  const typingClearTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!activeId) {
      setThread(null);
      return;
    }
    if (thread?.conversation.id === activeId) return;
    let cancelled = false;
    getMessages({ conversationId: activeId, limit: 50 }).then(
      (r) => {
        if (!cancelled) setThread(r);
      },
      () => {
        if (!cancelled) setThread(null);
      }
    );
    return () => {
      cancelled = true;
    };
  }, [activeId, thread?.conversation.id]);

  useEffect(() => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, [thread?.messages.length]);

  // Mark messages read once they scroll into view. We only observe messages
  // marked with data-message-id (set on unread inbound messages below).
  useEffect(() => {
    const root = scrollRef.current;
    if (!root || !activeId || !thread) return;
    if (typeof IntersectionObserver === "undefined") return;
    const sent = new Set<string>();
    const obs = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const id = (entry.target as HTMLElement).dataset.messageId;
          if (!id || sent.has(id)) continue;
          sent.add(id);
          obs.unobserve(entry.target);
          markMessageRead({ conversationId: activeId, messageId: id }).catch(() => {});
        }
      },
      { root, threshold: 0.6 }
    );
    const nodes = root.querySelectorAll<HTMLElement>("[data-message-id]");
    nodes.forEach((n) => obs.observe(n));
    return () => obs.disconnect();
  }, [activeId, thread]);

  const conversationChannel = activeId ? `private-conversation-${activeId}` : null;

  useRealtimeChannel(conversationChannel, "message", (raw) => {
    const data = raw as IncomingMessage;
    if (!data || data.conversationId !== activeId) return;
    setThread((t) => {
      if (!t) return t;
      if (t.messages.some((m) => m.id === data.id)) return t;
      // Drop optimistic placeholder if it matches our own echo.
      const filtered =
        data.fromId === meId
          ? t.messages.filter((m) => !(m.id.startsWith("tmp_") && m.content === data.content))
          : t.messages;
      return {
        ...t,
        messages: [
          ...filtered,
          {
            id: data.id,
            fromId: data.fromId,
            fromName: data.fromName,
            content: data.content,
            attachment: data.attachment,
            time: "now",
            read: false,
          },
        ],
      };
    });
    // Read receipts are emitted by the IntersectionObserver below when the
    // message scrolls into view, not on arrival.
  });

  useRealtimeChannel(conversationChannel, "message-read", (raw) => {
    const data = raw as ReadReceipt;
    if (!data || data.userId === meId) return;
    setThread((t) =>
      t
        ? {
            ...t,
            messages: t.messages.map((m) => (m.id === data.messageId ? { ...m, read: true } : m)),
          }
        : t
    );
  });

  useRealtimeChannel(conversationChannel, "client-typing", (raw) => {
    const data = raw as TypingEvent;
    if (!data || data.userId === meId) return;
    setTypingNames((prev) =>
      prev.includes(data.userName) ? prev : [...prev, data.userName]
    );
    if (typingClearTimer.current) clearTimeout(typingClearTimer.current);
    typingClearTimer.current = setTimeout(() => setTypingNames([]), 2500);
  });

  // Shared presence channel — every signed-in user joins it; members list
  // gives us the set of user IDs currently online.
  useRealtimePresence("presence-online", (members) => {
    setOnlineIds(new Set(members.map((m) => m.id)));
  });

  const active = conversations.find((c) => c.id === activeId) ?? null;

  const visibleConversations = useMemo(
    () =>
      !query
        ? conversations
        : conversations.filter((c) =>
            (c.participant?.name ?? c.title ?? "").toLowerCase().includes(query.toLowerCase())
          ),
    [query, conversations]
  );

  const send = () => {
    if (!activeId || !draft.trim()) return;
    const content = draft.trim();
    setDraft("");
    const tmpId = `tmp_${Date.now()}`;
    const optimistic: MessageDTO = {
      id: tmpId,
      fromId: meId,
      fromName: "You",
      content,
      time: "now",
      read: false,
    };
    setThread((t) => (t ? { ...t, messages: [...t.messages, optimistic] } : t));
    start(async () => {
      try {
        await sendMessage({ conversationId: activeId, content });
      } catch {
        setThread((t) =>
          t ? { ...t, messages: t.messages.filter((m) => m.id !== tmpId) } : t
        );
      }
    });
  };

  const onDraftChange = (v: string) => {
    setDraft(v);
    if (!activeId) return;
    const now = Date.now();
    if (now - lastTypingSent.current < 1000) return;
    lastTypingSent.current = now;
    emitClientEvent(`private-conversation-${activeId}`, "typing", {
      userId: meId,
      userName: "You",
    });
  };

  const accept = () => {
    if (!activeId) return;
    start(async () => {
      try {
        await acceptRequest(activeId);
        setThread((t) =>
          t ? { ...t, conversation: { ...t.conversation, requestPending: false } } : t
        );
      } catch {
        // ignore
      }
    });
  };
  const decline = () => {
    if (!activeId) return;
    start(async () => {
      try {
        await declineRequest(activeId);
        setActiveId(null);
        setThread(null);
      } catch {
        // ignore
      }
    });
  };

  return (
    <div className="px-6 py-6 max-w-7xl mx-auto">
      <div className="grid grid-cols-1 lg:grid-cols-[360px_1fr] gap-4 h-[calc(100vh-7rem)]">
        <Card className="flex flex-col min-h-0">
          <div className="p-4 border-b border-border">
            <div className="relative">
              <Search
                size={14}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-text-dim"
              />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search conversations"
                className="h-10 w-full rounded-lg bg-bg-elevated border border-border pl-9 pr-3 text-sm placeholder:text-text-dim focus:outline-none focus:border-primary/60"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto">
            {visibleConversations.length === 0 ? (
              <p className="p-4 text-sm text-text-muted">No conversations yet.</p>
            ) : (
              <ul>
                {visibleConversations.map((c) => {
                  const u = c.participant;
                  const isActive = c.id === activeId;
                  const online = u && onlineIds.has(u.id);
                  return (
                    <li key={c.id}>
                      <button
                        type="button"
                        onClick={() => setActiveId(c.id)}
                        className={
                          isActive
                            ? "w-full text-left flex items-start gap-3 p-4 border-l-2 border-primary bg-primary-soft/40"
                            : "w-full text-left flex items-start gap-3 p-4 border-l-2 border-transparent hover:bg-surface-2"
                        }
                      >
                        <div className="relative">
                          <Avatar name={u?.name ?? c.title ?? "?"} src={u?.avatarUrl} size="md" />
                          <span
                            aria-label={online ? "Online" : "Offline"}
                            className={
                              "absolute bottom-0 right-0 h-2.5 w-2.5 rounded-full ring-2 ring-bg " +
                              (online ? "bg-accent" : "bg-text-dim/60")
                            }
                          />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium truncate flex items-center gap-1">
                              {u?.name ?? c.title ?? "Conversation"}
                              {u?.verified && <VerifiedBadge size={11} />}
                            </span>
                            <span className="text-[10px] font-mono text-text-dim">{c.time}</span>
                          </div>
                          <p className="text-xs text-text-muted line-clamp-2 mt-0.5">
                            {c.lastMessage || (c.requestPending ? "Connection request" : "—")}
                          </p>
                          {c.kind === "booking" && (
                            <div className="mt-1 inline-flex items-center gap-1 text-[10px] text-primary">
                              <Briefcase size={10} /> Booking thread
                            </div>
                          )}
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </Card>

        <Card className="flex flex-col min-h-0">
          {!active || !thread ? (
            <div className="flex-1 flex items-center justify-center text-sm text-text-muted">
              Select a conversation to start chatting.
            </div>
          ) : (
            <>
              <div className="p-4 border-b border-border flex items-center gap-3">
                <Avatar
                  name={active.participant?.name ?? active.title ?? "?"}
                  src={active.participant?.avatarUrl}
                  size="md"
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-semibold">
                      {active.participant?.name ?? active.title ?? "Conversation"}
                    </span>
                    {active.participant?.verified && <VerifiedBadge size={13} />}
                    {active.participant?.role && (
                      <Badge tone="primary" className="ml-1">
                        {active.participant.role}
                      </Badge>
                    )}
                  </div>
                  {active.participant && onlineIds.has(active.participant.id) && (
                    <div className="text-[11px] font-mono text-accent mt-0.5">● online</div>
                  )}
                </div>
                <Badge tone="accent" className="font-mono inline-flex items-center gap-1.5">
                  <Lock size={11} /> Encrypted
                </Badge>
                <button className="h-9 w-9 rounded-lg hover:bg-surface-2 inline-flex items-center justify-center text-text-muted">
                  <Search size={16} />
                </button>
                {active.participant && (
                  <ReportButton
                    targetType="user"
                    targetId={active.participant.id}
                    label=""
                  />
                )}
              </div>

              {active.kind === "booking" && (
                <div className="m-4 rounded-xl border border-primary/30 bg-primary-soft/30 p-3 flex items-center gap-3 text-sm">
                  <Briefcase size={16} className="text-primary shrink-0" />
                  <div className="flex-1 min-w-0">
                    <div className="font-medium">Private booking thread</div>
                    <div className="text-xs text-text-muted">
                      Files shared here are scoped to this engagement and never surface on public profiles.
                    </div>
                  </div>
                  {active.bookingId && (
                    <Link
                      href={`/bookings/${active.bookingId}`}
                      className="text-xs text-primary hover:text-primary-hover whitespace-nowrap"
                    >
                      Open booking →
                    </Link>
                  )}
                </div>
              )}

              {thread.conversation.requestPending && thread.conversation.requestFrom !== meId && (
                <div className="m-4 rounded-xl bg-primary-soft/40 border border-primary/30 p-4 flex items-center gap-3">
                  <UserPlus size={16} className="text-primary" />
                  <div className="flex-1 text-sm">
                    <div className="font-medium">This person hasn&apos;t connected yet.</div>
                    <div className="text-text-muted text-xs mt-0.5">
                      Accept to start sharing documents.
                    </div>
                  </div>
                  <Button variant="outline" size="sm" onClick={decline} disabled={pending}>
                    Decline
                  </Button>
                  <Button size="sm" onClick={accept} disabled={pending}>
                    Accept Request
                  </Button>
                </div>
              )}

              <div ref={scrollRef} className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
                {thread.messages.length === 0 && (
                  <p className="text-center text-xs font-mono text-text-dim">
                    No messages yet — say hi.
                  </p>
                )}
                {thread.messages.map((m) => {
                  const isMe = m.fromId === meId;
                  const observe = !isMe && !m.read && !m.id.startsWith("tmp_");
                  return (
                    <div
                      key={m.id}
                      data-message-id={observe ? m.id : undefined}
                      className={isMe ? "flex justify-end" : "flex items-end gap-2"}
                    >
                      {!isMe && <Avatar name={m.fromName} size="sm" />}
                      <div className="max-w-md">
                        {!isMe && <div className="text-xs text-text-dim mb-1">{m.fromName}</div>}
                        <div
                          className={
                            isMe
                              ? "bg-primary text-white rounded-2xl rounded-br-sm px-4 py-2.5 text-sm"
                              : "bg-surface-2 text-text rounded-2xl rounded-bl-sm px-4 py-2.5 text-sm"
                          }
                        >
                          {m.content}
                          {m.attachment && (
                            <a
                              href={m.attachment.url}
                              target="_blank"
                              rel="noreferrer"
                              className="mt-3 rounded-xl bg-bg-elevated border border-border p-3 flex items-center gap-3"
                            >
                              <div className="h-9 w-9 rounded-lg bg-danger/15 text-danger flex items-center justify-center">
                                <FileText size={16} />
                              </div>
                              <div className="flex-1 min-w-0 text-text">
                                <div className="text-xs font-medium truncate">{m.attachment.name}</div>
                                <div className="text-[10px] font-mono text-text-dim">
                                  {(m.attachment.size / 1024).toFixed(1)} KB
                                </div>
                              </div>
                              <Download size={14} className="text-text-muted" />
                            </a>
                          )}
                        </div>
                        {isMe && (
                          <div className="text-[10px] font-mono text-text-dim mt-1 text-right inline-flex items-center gap-1 justify-end w-full">
                            {m.time} {m.read && <CheckCheck size={12} className="text-accent" />}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
                {typingNames.length > 0 && (
                  <div className="text-xs text-text-muted italic">
                    {typingNames.join(", ")} {typingNames.length === 1 ? "is" : "are"} typing…
                  </div>
                )}
              </div>

              <div className="p-4 border-t border-border">
                <div className="flex items-center gap-3 rounded-xl bg-bg-elevated border border-border px-3 h-12">
                  <button className="text-text-muted hover:text-text">
                    <Paperclip size={16} />
                  </button>
                  <input
                    value={draft}
                    onChange={(e) => onDraftChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        send();
                      }
                    }}
                    placeholder={
                      thread.conversation.requestPending
                        ? "Waiting for the other person to accept…"
                        : "Type a message…"
                    }
                    disabled={
                      thread.conversation.requestPending &&
                      thread.conversation.requestFrom !== meId
                    }
                    className="flex-1 bg-transparent text-sm placeholder:text-text-dim focus:outline-none disabled:opacity-60"
                  />
                  <Button
                    variant="accent"
                    size="sm"
                    onClick={send}
                    disabled={pending || !draft.trim()}
                  >
                    <Send size={12} /> send
                  </Button>
                </div>
              </div>
            </>
          )}
        </Card>
      </div>
    </div>
  );
}
