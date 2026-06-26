"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ZoomIn, ZoomOut, Loader2 } from "lucide-react";

// pdf.js is pulled in dynamically inside an effect so it never lands in the
// server bundle. The worker is served from /public/pdf-worker by the
// postinstall copy script.

type PdfDoc = {
  numPages: number;
  getPage: (n: number) => Promise<PdfPage>;
  destroy: () => Promise<void>;
};
type PdfPage = {
  getViewport: (opts: { scale: number }) => { width: number; height: number };
  render: (opts: { canvasContext: CanvasRenderingContext2D; viewport: { width: number; height: number } }) => {
    promise: Promise<void>;
    cancel?: () => void;
  };
};

export function PdfViewer({
  src,
  onScrubFlag,
  locked,
}: {
  src: string;
  onScrubFlag?: () => void;
  locked?: boolean;
}) {
  const [doc, setDoc] = useState<PdfDoc | null>(null);
  const [pageNum, setPageNum] = useState(1);
  const [scale, setScale] = useState(1.25);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const activeRender = useRef<{ cancel?: () => void } | null>(null);

  // Load the PDF (and the pdf.js lib + worker) once per src.
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const pdfjs = await import("pdfjs-dist");
        pdfjs.GlobalWorkerOptions.workerSrc = "/pdf-worker/pdf.worker.min.mjs";
        const task = pdfjs.getDocument({ url: src, withCredentials: true });
        const loaded = (await task.promise) as unknown as PdfDoc;
        if (cancelled) {
          await loaded.destroy();
          return;
        }
        setDoc(loaded);
        setPageNum(1);
        setLoading(false);
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : "Failed to load PDF");
        setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [src]);

  // Render the current page whenever doc / page / scale changes.
  useEffect(() => {
    if (!doc || !canvasRef.current) return;
    const canvas = canvasRef.current;
    let cancelled = false;
    (async () => {
      try {
        const page = await doc.getPage(pageNum);
        if (cancelled) return;
        const viewport = page.getViewport({ scale });
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        if (activeRender.current?.cancel) activeRender.current.cancel();
        const task = page.render({ canvasContext: ctx, viewport });
        activeRender.current = task;
        await task.promise;
      } catch (e) {
        if (cancelled) return;
        // RenderingCancelledException is normal when paging fast; ignore.
        if (e && typeof e === "object" && "name" in e && (e as { name?: string }).name === "RenderingCancelledException") return;
        setError(e instanceof Error ? e.message : "Failed to render page");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [doc, pageNum, scale]);

  // Defense-in-depth for locked folders. Block right-click, Ctrl/Cmd+P, +S,
  // +A inside the viewer's DOM (the canvas is part of our document, unlike
  // an iframe'd PDF — so these actually take effect).
  useEffect(() => {
    if (!locked) return;
    const node = wrapperRef.current;
    if (!node) return;
    const onCtx = (e: MouseEvent) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["p", "s", "a"].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    };
    const onDrag = (e: DragEvent) => e.preventDefault();
    node.addEventListener("contextmenu", onCtx);
    node.addEventListener("dragstart", onDrag);
    document.addEventListener("keydown", onKey);
    return () => {
      node.removeEventListener("contextmenu", onCtx);
      node.removeEventListener("dragstart", onDrag);
      document.removeEventListener("keydown", onKey);
    };
  }, [locked]);

  // Scrub detector — counts page-jump events inside a 5-second window. >12
  // events fires `onScrubFlag` (debounced via parent), which logs server-side.
  const scrubState = useRef({ count: 0, resetAt: 0, fired: false });
  function bumpScrub() {
    const now = Date.now();
    const s = scrubState.current;
    if (now > s.resetAt) {
      s.count = 0;
      s.resetAt = now + 5000;
      s.fired = false;
    }
    s.count++;
    if (s.count > 12 && !s.fired) {
      s.fired = true;
      onScrubFlag?.();
    }
  }

  const total = doc?.numPages ?? 0;
  const goto = (n: number) => {
    if (!total) return;
    const next = Math.min(Math.max(1, n), total);
    if (next !== pageNum) {
      bumpScrub();
      setPageNum(next);
    }
  };

  // Cleanup on unmount.
  useEffect(() => {
    return () => {
      if (activeRender.current?.cancel) activeRender.current.cancel();
      doc?.destroy().catch(() => {});
    };
  }, [doc]);

  const pageInput = useMemo(() => `${pageNum} / ${total || "—"}`, [pageNum, total]);

  if (error) {
    return (
      <div className="flex flex-col items-center justify-center h-full text-white/80 p-8 text-center">
        <p className="text-sm">Couldn't load this PDF.</p>
        <p className="text-xs font-mono text-white/40 mt-2">{error}</p>
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className="flex flex-col h-full select-none">
      <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-white/10 bg-black/40 text-white text-xs">
        <div className="flex items-center gap-1">
          <button
            onClick={() => goto(pageNum - 1)}
            disabled={pageNum <= 1 || loading}
            className="h-7 w-7 rounded inline-flex items-center justify-center hover:bg-white/10 disabled:opacity-30"
            aria-label="Previous page"
          >
            <ChevronLeft size={14} />
          </button>
          <span className="font-mono text-[11px] min-w-[60px] text-center">{pageInput}</span>
          <button
            onClick={() => goto(pageNum + 1)}
            disabled={pageNum >= total || loading}
            className="h-7 w-7 rounded inline-flex items-center justify-center hover:bg-white/10 disabled:opacity-30"
            aria-label="Next page"
          >
            <ChevronRight size={14} />
          </button>
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setScale((s) => Math.max(0.5, s - 0.25))}
            className="h-7 w-7 rounded inline-flex items-center justify-center hover:bg-white/10"
            aria-label="Zoom out"
          >
            <ZoomOut size={14} />
          </button>
          <span className="font-mono text-[11px] w-12 text-center">
            {Math.round(scale * 100)}%
          </span>
          <button
            onClick={() => setScale((s) => Math.min(3, s + 0.25))}
            className="h-7 w-7 rounded inline-flex items-center justify-center hover:bg-white/10"
            aria-label="Zoom in"
          >
            <ZoomIn size={14} />
          </button>
        </div>
      </div>
      <div
        className="flex-1 overflow-auto bg-black/90 flex items-start justify-center p-4"
        onScroll={() => bumpScrub()}
      >
        {loading ? (
          <div className="flex flex-col items-center justify-center text-white/80 mt-20">
            <Loader2 size={20} className="animate-spin" />
            <span className="text-xs mt-2 font-mono">Decrypting & rendering…</span>
          </div>
        ) : (
          <canvas
            ref={canvasRef}
            className="shadow-2xl"
            // Last-line CSS hint for "please don't print" — irrelevant for
            // canvases since print rasterises them, but consistent with locked
            // semantics.
            style={{ maxWidth: "100%" }}
          />
        )}
      </div>
    </div>
  );
}
