"use client";
import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Lock,
  ShieldCheck,
  Folder,
  FileText,
  FileSpreadsheet,
  FileType,
  Image as ImageIcon,
  Eye,
  Download,
  Clock,
  ExternalLink,
  X,
  FileCheck2,
} from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import { flagDDScrub, signDDNda, type DDDocumentDTO } from "@/server/actions/dd-room";
import { PdfViewer } from "./pdf-viewer";

type ActiveView = {
  state: "active";
  startup: { id: string; name: string };
  folders: { name: string; locked: boolean; count: number }[];
  documents: DDDocumentDTO[];
  ndaUrl: string | null;
};

type Props =
  | {
      mode: "pending-nda";
      startupId: string;
      nda: { markdown: string | null; fileUrl: string | null; version: number };
    }
  | { mode: "active"; view: ActiveView };

export function InvestorDDRoom(props: Props) {
  if (props.mode === "pending-nda") {
    return <NdaGate startupId={props.startupId} nda={props.nda} />;
  }
  return <ActiveDDRoom view={props.view} />;
}

function NdaGate({
  startupId,
  nda,
}: {
  startupId: string;
  nda: { markdown: string | null; fileUrl: string | null; version: number };
}) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <PageGrid>
      <Card className="p-8 max-w-2xl mx-auto">
        <div className="flex items-center gap-2">
          <ShieldCheck size={20} className="text-primary" />
          <h1 className="font-display text-2xl font-semibold">Sign NDA to continue</h1>
        </div>
        <p className="text-sm text-text-muted mt-2">
          Access to this DD Room is conditional on agreeing to the non-disclosure terms
          below. A signed PDF will be generated and shared with both parties.
          {nda.version > 0 && (
            <span className="font-mono text-[10px] ml-2">v{nda.version}</span>
          )}
        </p>

        <div className="mt-4 max-h-72 overflow-auto rounded-lg border border-border bg-bg-elevated p-4 text-sm whitespace-pre-wrap leading-relaxed">
          {nda.markdown ??
            (nda.fileUrl
              ? `The startup has provided a hosted NDA at:\n\n${nda.fileUrl}\n\nBy signing below you confirm you have read and agreed to it.`
              : "The Receiving Party agrees to keep confidential all non-public information disclosed by the Disclosing Party, to use it solely for evaluating a potential investment, and not to share it with third parties. Obligations survive for two years.")}
        </div>
        {nda.fileUrl && (
          <a
            href={nda.fileUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs text-primary underline mt-2 inline-flex items-center gap-1"
          >
            <ExternalLink size={11} /> View hosted PDF
          </a>
        )}

        <div className="mt-5 space-y-3">
          <div>
            <div className="font-mono text-[10px] uppercase text-text-dim mb-1">
              Your full legal name
            </div>
            <Input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Jane Q. Investor"
              autoFocus
            />
          </div>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              checked={agreed}
              onChange={(e) => setAgreed(e.target.checked)}
              className="mt-1"
            />
            <span>
              I have read and agree to the NDA. I understand my electronic signature
              has the same legal effect as a handwritten one, and that all downloads
              from this room are watermarked with my identity.
            </span>
          </label>
          {error && <div className="text-xs text-danger">{error}</div>}
          <div className="flex justify-end">
            <Button
              disabled={pending || !agreed || name.trim().length < 2}
              onClick={() =>
                start(async () => {
                  setError(null);
                  try {
                    await signDDNda({ startupId, fullName: name.trim() });
                    router.refresh();
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Failed");
                  }
                })
              }
            >
              <FileCheck2 size={14} /> Sign &amp; enter DD Room
            </Button>
          </div>
        </div>
      </Card>
    </PageGrid>
  );
}

function ActiveDDRoom({ view }: { view: ActiveView }) {
  const allFolderName = "All";
  const folderOptions = useMemo(
    () => [{ name: allFolderName, locked: false, count: view.documents.length }, ...view.folders],
    [view.folders, view.documents.length]
  );
  const [activeFolder, setActiveFolder] = useState<string>(allFolderName);
  const [opened, setOpened] = useState<DDDocumentDTO | null>(null);

  const filtered = useMemo(
    () =>
      activeFolder === allFolderName
        ? view.documents
        : view.documents.filter((d) => d.folder === activeFolder),
    [view.documents, activeFolder]
  );

  const folderObj = view.folders.find((f) => f.name === activeFolder);
  const folderLocked = folderObj?.locked ?? false;

  return (
    <PageGrid>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 text-sm text-text-muted">
          <span>DD Rooms</span>
          <span>›</span>
          <span className="text-text">{view.startup.name}</span>
          <span className="text-border-strong">|</span>
          <Badge tone="accent" className="font-mono inline-flex items-center gap-1">
            <Lock size={11} /> NDA ON FILE
          </Badge>
        </div>
        <div className="flex items-center gap-2">
          {view.ndaUrl && (
            <a
              href={view.ndaUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-text-muted hover:text-text underline inline-flex items-center gap-1"
            >
              <FileCheck2 size={12} /> View signed NDA
            </a>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr] gap-4">
        <Card className="p-4 h-fit">
          <div className="font-display text-base font-semibold mb-3 flex items-center gap-2">
            <Folder size={16} className="text-primary" /> Directory
          </div>
          <ul className="space-y-1">
            {folderOptions.map((f) => (
              <li
                key={f.name}
                onClick={() => setActiveFolder(f.name)}
                className={cn(
                  "flex items-center justify-between px-3 h-9 rounded-lg text-sm cursor-pointer",
                  activeFolder === f.name
                    ? "bg-primary-soft text-primary"
                    : "text-text-muted hover:text-text hover:bg-surface-2"
                )}
              >
                <span className="inline-flex items-center gap-2 truncate">
                  {f.locked ? <Lock size={14} /> : <Folder size={14} />} {f.name}
                </span>
                <span className="font-mono text-[11px] text-text-dim">{f.count}</span>
              </li>
            ))}
          </ul>
        </Card>

        <div className="space-y-4">
          <div className="flex items-end justify-between">
            <div>
              <h1 className="font-display text-3xl font-semibold flex items-center gap-2">
                {activeFolder}
                {folderLocked && (
                  <Badge tone="accent" className="font-mono text-[10px]">
                    LOCKED
                  </Badge>
                )}
              </h1>
              <p className="text-sm text-text-muted">
                {filtered.length} document{filtered.length === 1 ? "" : "s"} ·
                downloads include your name &amp; timestamp on every page.
              </p>
            </div>
          </div>

          {filtered.length === 0 ? (
            <Card className="p-8 text-center text-sm text-text-muted">
              No documents in this folder yet.
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {filtered.map((d) => (
                <ViewerCard
                  key={d.id}
                  doc={d}
                  locked={view.folders.find((f) => f.name === d.folder)?.locked ?? false}
                  onOpen={() => setOpened(d)}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {opened && (
        <DocViewerModal
          doc={opened}
          locked={view.folders.find((f) => f.name === opened.folder)?.locked ?? false}
          onClose={() => setOpened(null)}
        />
      )}
    </PageGrid>
  );
}

function ViewerCard({
  doc,
  locked,
  onOpen,
}: {
  doc: DDDocumentDTO;
  locked: boolean;
  onOpen: () => void;
}) {
  return (
    <Card className="p-4 hover:border-border-strong transition">
      <DocIcon kind={doc.kind} />
      <div className="mt-3 text-sm font-medium break-all" title={doc.name}>
        {doc.name}
      </div>
      <div className="mt-1 font-mono text-[10px] text-text-dim">
        {humanSize(doc.sizeBytes)} · {doc.folder}
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" variant="secondary" className="flex-1" onClick={onOpen}>
          <Eye size={12} /> View
        </Button>
        {!locked && (
          <a
            href={`/api/dd-docs/${doc.id}?mode=download`}
            className="flex-1 text-center h-8 rounded-md border border-border text-xs inline-flex items-center justify-center gap-1 hover:bg-surface-2"
          >
            <Download size={12} /> Download
          </a>
        )}
      </div>
      {locked && (
        <p className="text-[10px] font-mono text-text-dim mt-2 text-center">
          Download disabled — view-only folder
        </p>
      )}
    </Card>
  );
}

// Embedded viewer. PDFs render inline using the browser's PDF plugin via an
// <iframe> pointed at the watermarking route. For other formats we surface a
// "Open in new tab" affordance plus a metadata sidecar.
function DocViewerModal({
  doc,
  locked,
  onClose,
}: {
  doc: DDDocumentDTO;
  locked: boolean;
  onClose: () => void;
}) {
  const viewUrl = `/api/dd-docs/${doc.id}?mode=view`;
  const router = useRouter();

  // Phase 5.3 — re-check access every 30s. The dd-docs route exports a HEAD
  // handler that runs the same auth check as GET but never serves bytes; a
  // 404 means the founder revoked us mid-session, so we close the viewer and
  // refresh so the parent index re-fetches.
  useEffect(() => {
    let cancelled = false;
    const check = async () => {
      try {
        const res = await fetch(viewUrl, { method: "HEAD", cache: "no-store" });
        if (!cancelled && res.status === 404) {
          onClose();
          router.refresh();
        }
      } catch {
        /* network blip — ignore */
      }
    };
    const i = setInterval(check, 30 * 1000);
    return () => {
      cancelled = true;
      clearInterval(i);
    };
  }, [viewUrl, router, onClose]);

  // Defense-in-depth: disable right-click + print shortcuts on the modal
  // wrapper. The PdfViewer itself adds the same handlers on its canvas
  // wrapper (which is where they actually take effect for PDF content).
  const innerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!locked) return;
    const node = innerRef.current;
    if (!node) return;
    const onCtx = (e: MouseEvent) => e.preventDefault();
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && ["p", "s", "a"].includes(e.key.toLowerCase())) {
        e.preventDefault();
      }
    };
    node.addEventListener("contextmenu", onCtx);
    document.addEventListener("keydown", onKey);
    return () => {
      node.removeEventListener("contextmenu", onCtx);
      document.removeEventListener("keydown", onKey);
    };
  }, [locked]);

  // 5.8 — when the PdfViewer signals bulk-screenshot behaviour, post a flag
  // to the server (which logs to DDViewLog and notifies the founder, throttled
  // to once per 6h). The viewer also surfaces a banner.
  const [throttled, setThrottled] = useState(false);
  const lastFlagAt = useRef(0);
  const handleScrubFlag = () => {
    setThrottled(true);
    const now = Date.now();
    if (now - lastFlagAt.current < 30_000) return; // client-side dedupe
    lastFlagAt.current = now;
    flagDDScrub({ documentId: doc.id, events: 12, windowMs: 5000 }).catch(() => {});
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/80 flex items-stretch justify-center p-4"
      onClick={onClose}
    >
      <div
        ref={innerRef}
        className="w-full max-w-5xl rounded-2xl border border-border bg-surface flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-border">
          <div className="min-w-0">
            <div className="text-sm font-medium truncate">{doc.name}</div>
            <div className="text-[11px] font-mono text-text-dim">
              {doc.folder} · {humanSize(doc.sizeBytes)}
              {locked && (
                <Badge tone="accent" className="ml-2 font-mono text-[10px]">
                  LOCKED
                </Badge>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!locked && (
              <a
                href={`/api/dd-docs/${doc.id}?mode=download`}
                className="h-8 px-3 rounded-md border border-border text-xs inline-flex items-center gap-1 hover:bg-surface-2"
              >
                <Download size={12} /> Download
              </a>
            )}
            <button
              onClick={onClose}
              className="h-8 w-8 inline-flex items-center justify-center rounded-md text-text-muted hover:text-text hover:bg-surface-2"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 bg-black relative">
          {doc.kind === "pdf" ? (
            <PdfViewer src={viewUrl} locked={locked} onScrubFlag={handleScrubFlag} />
          ) : doc.kind === "image" ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={viewUrl}
              alt={doc.name}
              className="w-full h-full object-contain bg-black"
              draggable={false}
            />
          ) : (
            <NonPdfFallback url={viewUrl} doc={doc} />
          )}

          {/* Phantom-watermark on top of the viewer too, so screenshots include it */}
          <div
            className="pointer-events-none absolute inset-0 flex items-center justify-center"
            aria-hidden
          >
            <div className="text-white/15 text-3xl font-display rotate-[-30deg] select-none">
              CONFIDENTIAL · {doc.id.slice(-6)}
            </div>
          </div>
        </div>

        {throttled && (
          <div className="px-5 py-2 text-[11px] font-mono bg-warning/10 text-warning border-t border-border">
            Rapid scrolling detected. Continued bulk-screenshot behaviour will be
            flagged to the startup.
          </div>
        )}
      </div>
    </div>
  );
}

function NonPdfFallback({ url, doc }: { url: string; doc: DDDocumentDTO }) {
  return (
    <div className="flex flex-col items-center justify-center h-full text-white/80 p-8 text-center">
      <DocIcon kind={doc.kind} />
      <p className="text-sm mt-4">
        Preview for {doc.kind.toUpperCase()} files isn't available in-browser.
      </p>
      <a
        href={url}
        target="_blank"
        rel="noreferrer"
        className="mt-4 h-9 px-4 rounded-md bg-primary text-white text-sm inline-flex items-center gap-2"
      >
        <ExternalLink size={14} /> Open in new tab
      </a>
    </div>
  );
}

function DocIcon({ kind }: { kind: DDDocumentDTO["kind"] }) {
  if (kind === "pdf")
    return (
      <div className="h-12 w-12 rounded-xl bg-danger/15 text-danger flex items-center justify-center">
        <FileText size={20} />
      </div>
    );
  if (kind === "xlsx")
    return (
      <div className="h-12 w-12 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center">
        <FileSpreadsheet size={20} />
      </div>
    );
  if (kind === "image")
    return (
      <div className="h-12 w-12 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center">
        <ImageIcon size={20} />
      </div>
    );
  return (
    <div className="h-12 w-12 rounded-xl bg-info/15 text-info flex items-center justify-center">
      <FileType size={20} />
    </div>
  );
}

function humanSize(b: number) {
  if (!b) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let n = b;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i++;
  }
  return `${n.toFixed(n >= 10 ? 0 : 1)} ${units[i]}`;
}
