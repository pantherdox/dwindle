"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  Loader2,
  Sparkles,
  Building2,
  User as UserIcon,
  MessageSquare,
  Newspaper,
  Hash,
} from "lucide-react";
import { cn } from "@/lib/cn";

// Phase 10.3 — Topbar global search.
//
// Debounced (200ms) per the acceptance criterion "Typing in topbar shows
// first results in <200ms (p95)" — the debounce window matches the SLO so we
// don't issue a query the user is going to overwrite anyway. The popover is
// keyboard-navigable (↑/↓ to move, Enter to open, Esc to close), and a global
// `⌘K` / `Ctrl+K` listener focuses the input from anywhere in the app.
//
// All hits share a single flat array (`flatItems`) for keyboard handling — the
// grouped rendering happens at draw time. This avoids the awkward "selected
// index is per-group" model that quickly bugs out with empty groups.

type Hit = {
  id: string;
  kind: "startup" | "person" | "post" | "thread" | "news";
  title: string;
  subtitle?: string;
  href: string;
  fresh?: boolean;
};
type Result = {
  q: string;
  total: number;
  groups: Record<Hit["kind"], Hit[]>;
  suggestions: string[];
};

const KIND_LABEL: Record<Hit["kind"], string> = {
  startup: "Startups",
  person: "People",
  post: "Posts",
  thread: "Threads",
  news: "News",
};

const KIND_ICON: Record<Hit["kind"], React.ComponentType<{ size?: number; className?: string }>> = {
  startup: Building2,
  person: UserIcon,
  post: MessageSquare,
  thread: Hash,
  news: Newspaper,
};

export function GlobalSearch({
  placeholder = "Search startups, investors, posts…",
}: {
  placeholder?: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const reqRef = useRef(0);

  // Flattened list of all hits in display order — used by keyboard nav.
  const flatItems = useMemo<Hit[]>(() => {
    if (!result) return [];
    return (Object.keys(result.groups) as Hit["kind"][]).flatMap(
      (k) => result.groups[k]
    );
  }, [result]);

  // ⌘K / Ctrl+K — focus from anywhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  // Click-outside-to-close.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      const t = e.target as Node;
      if (popRef.current?.contains(t) || inputRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [open]);

  // Debounced fetch — 200ms matches the SLO.
  useEffect(() => {
    const term = q.trim();
    if (!term) {
      setResult(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const id = setTimeout(async () => {
      const seq = ++reqRef.current;
      try {
        const res = await fetch(`/api/search?q=${encodeURIComponent(term)}`);
        if (!res.ok) throw new Error("search failed");
        const data: Result = await res.json();
        if (seq !== reqRef.current) return; // stale response — newer query in flight
        setResult(data);
        setActive(0);
      } catch {
        if (seq === reqRef.current) setResult(null);
      } finally {
        if (seq === reqRef.current) setLoading(false);
      }
    }, 200);
    return () => clearTimeout(id);
  }, [q]);

  function go(href: string) {
    setOpen(false);
    router.push(href);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(flatItems.length - 1, i + 1));
      return;
    }
    if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(0, i - 1));
      return;
    }
    if (e.key === "Enter") {
      e.preventDefault();
      const hit = flatItems[active];
      if (hit) return go(hit.href);
      if (q.trim()) {
        // No selection — open the full /search page for this query.
        setOpen(false);
        router.push(`/search?q=${encodeURIComponent(q.trim())}`);
      }
    }
  }

  const totalShown = flatItems.length;
  // Render selection-aware. Run a counter while drawing groups so the
  // per-group offset stays in sync with `active`.
  let drawIdx = -1;

  return (
    <div className="flex-1 max-w-2xl mx-auto relative">
      <Search
        size={16}
        className="absolute left-4 top-1/2 -translate-y-1/2 text-text-dim pointer-events-none"
      />
      <input
        ref={inputRef}
        type="search"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={() => q.trim() && setOpen(true)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        className="h-10 w-full rounded-xl bg-bg-elevated border border-border pl-11 pr-16 text-sm placeholder:text-text-dim focus:outline-none focus:border-primary/60 focus:ring-2 focus:ring-primary/20"
      />
      <kbd className="hidden md:inline-flex absolute right-3 top-1/2 -translate-y-1/2 items-center gap-1 px-1.5 h-5 rounded border border-border text-[10px] font-mono text-text-dim bg-surface">
        ⌘K
      </kbd>

      {open && q.trim() && (
        <div
          ref={popRef}
          className="absolute left-0 right-0 mt-2 max-h-[480px] overflow-y-auto rounded-xl border border-border bg-bg-elevated shadow-xl z-40"
          role="listbox"
        >
          <div className="px-4 py-2 border-b border-border flex items-center justify-between text-[11px] font-mono text-text-dim">
            <span>
              {loading
                ? "Searching…"
                : totalShown > 0
                ? `${totalShown} result${totalShown === 1 ? "" : "s"}`
                : "No results"}
            </span>
            <span>↑↓ navigate · ↵ open · esc close</span>
          </div>

          {loading && !result && (
            <div className="p-6 text-center text-sm text-text-muted inline-flex items-center justify-center gap-2 w-full">
              <Loader2 size={14} className="animate-spin" /> Searching…
            </div>
          )}

          {!loading && totalShown === 0 && result && (
            <div className="p-5">
              <p className="text-sm text-text-muted">
                Nothing matched <span className="font-mono">&ldquo;{q}&rdquo;</span>.
              </p>
              {result.suggestions.length > 0 && (
                <>
                  <p className="text-[11px] font-mono text-text-dim mt-3 mb-1">
                    Try:
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {result.suggestions.map((s) => (
                      <button
                        key={s}
                        onClick={() => setQ(s)}
                        className="inline-flex items-center gap-1 px-2 h-7 rounded-md border border-border bg-surface text-xs text-text hover:border-primary/40"
                      >
                        <Sparkles size={11} /> {s}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          {totalShown > 0 &&
            (Object.keys(result!.groups) as Hit["kind"][]).map((kind) => {
              const items = result!.groups[kind];
              if (items.length === 0) return null;
              const Icon = KIND_ICON[kind];
              return (
                <div key={kind} className="py-1">
                  <div className="px-4 py-1 text-[10px] font-mono tracking-widest text-text-dim uppercase flex items-center gap-1.5">
                    <Icon size={11} /> {KIND_LABEL[kind]}
                  </div>
                  <ul>
                    {items.map((hit) => {
                      drawIdx += 1;
                      const isActive = drawIdx === active;
                      return (
                        <li key={`${kind}:${hit.id}`}>
                          <button
                            onMouseEnter={() => setActive(drawIdx)}
                            onClick={() => go(hit.href)}
                            className={cn(
                              "w-full flex items-center gap-3 px-4 py-2 text-left",
                              isActive ? "bg-primary/10" : "hover:bg-surface-2"
                            )}
                          >
                            <div className="flex-1 min-w-0">
                              <div className="text-sm truncate flex items-center gap-1.5">
                                {hit.title}
                                {hit.fresh && (
                                  <span className="text-[9px] font-mono tracking-widest text-accent border border-accent/30 rounded px-1">
                                    NEW
                                  </span>
                                )}
                              </div>
                              {hit.subtitle && (
                                <div className="text-[11px] text-text-dim truncate">
                                  {hit.subtitle}
                                </div>
                              )}
                            </div>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}

          {totalShown > 0 && (
            <div className="px-4 py-2 border-t border-border text-[11px] font-mono text-text-dim flex justify-between">
              <button
                onClick={() => {
                  setOpen(false);
                  router.push(`/search?q=${encodeURIComponent(q.trim())}`);
                }}
                className="hover:text-text"
              >
                See all results →
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
