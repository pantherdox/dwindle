"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { useRealtimeChannel } from "@/lib/realtime/use-channel";
import {
  listNotifications,
  markNotificationsRead,
} from "@/server/actions/notifications";

type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  url?: string;
  read: boolean;
  time: string;
};

export type NotificationBellInitial = {
  unread: number;
  items: NotificationItem[];
  hasMore: boolean;
  nextCursor: string | null;
};

export function NotificationBell({
  userId,
  initial,
}: {
  userId: string;
  initial: NotificationBellInitial;
}) {
  const [unread, setUnread] = useState(initial.unread);
  const [items, setItems] = useState<NotificationItem[]>(initial.items);
  const [cursor, setCursor] = useState<string | null>(initial.nextCursor);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [open, setOpen] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [pending, start] = useTransition();
  const popRef = useRef<HTMLDivElement | null>(null);
  const btnRef = useRef<HTMLButtonElement | null>(null);

  useRealtimeChannel(userId ? `private-user-${userId}` : null, "notification", (raw) => {
    const data = raw as {
      id: string;
      type: string;
      payload: { title: string; body?: string; url?: string };
      createdAt?: string;
    };
    setUnread((n) => n + 1);
    setItems((prev) => [
      {
        id: data.id,
        type: data.type,
        title: data.payload?.title ?? "",
        body: data.payload?.body ?? "",
        url: data.payload?.url,
        read: false,
        time: "now",
      },
      ...prev,
    ]);
  });

  useRealtimeChannel(userId ? `private-user-${userId}` : null, "notification-read", (raw) => {
    const data = raw as { id: string | null; all: boolean };
    if (data.all) {
      setUnread(0);
      setItems((prev) => prev.map((n) => ({ ...n, read: true })));
    } else if (data.id) {
      setItems((prev) =>
        prev.map((n) => (n.id === data.id ? { ...n, read: true } : n))
      );
      setUnread((n) => Math.max(0, n - 1));
    }
  });

  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  const markAll = () => {
    start(async () => {
      try {
        await markNotificationsRead({ all: true });
      } catch {}
    });
  };

  const onItemClick = (n: NotificationItem) => {
    if (!n.read) {
      markNotificationsRead({ id: n.id }).catch(() => {});
    }
    if (n.url) {
      window.location.href = n.url;
    }
  };

  const loadMore = async () => {
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await listNotifications({ limit: 20, before: cursor });
      setItems((prev) => [...prev, ...res.items]);
      setCursor(res.nextCursor);
      setHasMore(res.hasMore);
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <div className="relative">
      <button
        ref={btnRef}
        aria-label="Notifications"
        onClick={() => setOpen((v) => !v)}
        className="relative h-10 w-10 rounded-xl flex items-center justify-center text-text-muted hover:text-text hover:bg-surface-2 transition"
      >
        <Bell size={18} />
        {unread > 0 && (
          <span className="absolute top-1.5 right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-danger text-[10px] font-mono text-white flex items-center justify-center">
            {unread > 99 ? "99+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div
          ref={popRef}
          className="absolute right-0 mt-2 w-[360px] max-h-[480px] bg-bg-elevated border border-border rounded-xl shadow-xl overflow-hidden z-40 flex flex-col"
        >
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <div className="text-sm font-semibold">Notifications</div>
            <button
              onClick={markAll}
              disabled={pending || unread === 0}
              className="text-[11px] font-mono text-primary hover:text-primary-hover disabled:opacity-40 inline-flex items-center gap-1"
            >
              <CheckCheck size={12} /> Mark all read
            </button>
          </div>
          <div className="flex-1 overflow-y-auto">
            {items.length === 0 ? (
              <p className="p-6 text-sm text-text-muted text-center">You&apos;re all caught up.</p>
            ) : (
              <>
                <ul className="divide-y divide-border">
                  {items.map((n) => (
                    <li key={n.id}>
                      <button
                        onClick={() => onItemClick(n)}
                        className={
                          "w-full text-left px-4 py-3 hover:bg-surface-2 flex gap-3 " +
                          (n.read ? "opacity-70" : "")
                        }
                      >
                        <span
                          className={
                            "mt-1.5 h-2 w-2 rounded-full flex-none " +
                            (n.read ? "bg-transparent" : "bg-primary")
                          }
                        />
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate">{n.title}</div>
                          {n.body && (
                            <div className="text-xs text-text-muted line-clamp-2 mt-0.5">{n.body}</div>
                          )}
                          <div className="text-[10px] font-mono text-text-dim mt-1">{n.time}</div>
                        </div>
                      </button>
                    </li>
                  ))}
                </ul>
                {hasMore && (
                  <button
                    onClick={loadMore}
                    disabled={loadingMore}
                    className="w-full py-3 text-xs font-mono text-primary hover:bg-surface-2 border-t border-border disabled:opacity-50"
                  >
                    {loadingMore ? "Loading…" : "Load older"}
                  </button>
                )}
              </>
            )}
          </div>
          <div className="px-4 py-2 border-t border-border text-[11px] font-mono text-text-dim">
            <a href="/settings/notifications" className="hover:text-text">Notification settings →</a>
          </div>
        </div>
      )}
    </div>
  );
}
