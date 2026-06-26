"use client";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Lock,
  Folder,
  KeyRound,
  FileText,
  FileSpreadsheet,
  FileType,
  ImageIcon,
  UploadCloud,
  Plus,
  Trash2,
  Send,
  ChevronDown,
  Clock,
  Eye,
  Download,
  X,
  AlertCircle,
} from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { VerifiedBadge } from "@/components/ui/verified";
import { cn } from "@/lib/cn";
import {
  confirmDDUpload,
  createDDFolder,
  deleteDDDocument,
  deleteDDFolder,
  getDDUploadUrl,
  inviteDDAccess,
  revokeAllAccessForUser,
  saveDDNdaTemplate,
  toggleDDAccess,
  updateDDAccessScope,
  type DDAccessDTO,
  type DDDocumentDTO,
  type DDFolderDTO,
  type ActivityRow,
  type HeatmapRow,
} from "@/server/actions/dd-room";

type Props = {
  data: {
    startup: { id: string; name: string } | null;
    folders: DDFolderDTO[];
    documents: DDDocumentDTO[];
    pending: DDAccessDTO[];
    active: DDAccessDTO[];
    revoked: DDAccessDTO[];
    ndaTemplate: { id: string; version: number; markdown: string | null; fileUrl: string | null } | null;
    storageProvider: "r2" | "s3" | "local";
  };
  activity: ActivityRow[];
  heatmap: HeatmapRow[];
};

const ACCEPT =
  "application/pdf,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,application/vnd.ms-powerpoint,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/png,image/jpeg";

export function FounderDDRoom({ data, activity, heatmap }: Props) {
  const router = useRouter();
  const [activeFolder, setActiveFolder] = useState<string>(
    data.folders[0]?.name ?? "Financial Docs"
  );
  const [modal, setModal] = useState<null | "nda" | "invite" | "newFolder" | "scope">(null);
  const [scopeTarget, setScopeTarget] = useState<DDAccessDTO | null>(null);

  const filtered = useMemo(
    () => data.documents.filter((d) => d.folder === activeFolder),
    [data.documents, activeFolder]
  );

  const activeFolderObj = data.folders.find((f) => f.name === activeFolder);

  return (
    <PageGrid>
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div className="flex items-center gap-3 text-sm text-text-muted">
          <span>My Startup</span>
          <span>›</span>
          <span className="text-text">DD Room</span>
          <span className="text-border-strong">|</span>
          <Badge tone="accent" className="font-mono inline-flex items-center gap-1">
            <Lock size={11} /> SECURE &amp; ENCRYPTED
          </Badge>
          {data.storageProvider === "local" && (
            <Badge tone="warning" className="font-mono inline-flex items-center gap-1">
              <AlertCircle size={11} /> LOCAL STORAGE (dev)
            </Badge>
          )}
        </div>
        <div className="flex items-center gap-2">
          <Badge tone="primary" className="inline-flex items-center gap-1.5 px-3 py-1.5">
            <KeyRound size={12} /> {data.active.length} have access · {data.pending.length} pending NDA
          </Badge>
          <Button size="sm" variant="secondary" onClick={() => setModal("nda")}>
            NDA template
          </Button>
          <Button size="sm" variant="primary" onClick={() => setModal("invite")}>
            <Plus size={14} /> Invite investor
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[240px_1fr_340px] gap-4">
        <FolderRail
          folders={data.folders}
          activeFolder={activeFolder}
          onSelect={setActiveFolder}
          onNew={() => setModal("newFolder")}
        />

        <DocumentColumn
          folder={activeFolderObj}
          documents={filtered}
          startupId={data.startup?.id ?? ""}
          onChange={() => router.refresh()}
        />

        <AccessRail
          pending={data.pending}
          active={data.active}
          revoked={data.revoked}
          onToggle={async (accessId, enabled) => {
            await toggleDDAccess({ accessId, enabled });
            router.refresh();
          }}
          onRevokeAll={async (userId) => {
            await revokeAllAccessForUser({ userId });
            router.refresh();
          }}
          onScope={(access) => {
            setScopeTarget(access);
            setModal("scope");
          }}
        />
      </div>

      <ActivityPanel rows={activity} heatmap={heatmap} />

      {modal === "newFolder" && (
        <NewFolderModal
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            router.refresh();
          }}
        />
      )}
      {modal === "nda" && (
        <NdaTemplateModal
          initial={data.ndaTemplate?.markdown ?? ""}
          version={data.ndaTemplate?.version ?? 0}
          fileUrl={data.ndaTemplate?.fileUrl ?? ""}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            router.refresh();
          }}
        />
      )}
      {modal === "invite" && (
        <InviteModal
          folders={data.folders.map((f) => f.name)}
          onClose={() => setModal(null)}
          onDone={() => {
            setModal(null);
            router.refresh();
          }}
        />
      )}
      {modal === "scope" && scopeTarget && (
        <ScopeModal
          access={scopeTarget}
          folders={data.folders.map((f) => f.name)}
          onClose={() => {
            setModal(null);
            setScopeTarget(null);
          }}
          onDone={() => {
            setModal(null);
            setScopeTarget(null);
            router.refresh();
          }}
        />
      )}
    </PageGrid>
  );
}

// ────────────────────────────────────────────────────────────────────────────
//  Folder rail
// ────────────────────────────────────────────────────────────────────────────

function FolderRail({
  folders,
  activeFolder,
  onSelect,
  onNew,
}: {
  folders: DDFolderDTO[];
  activeFolder: string;
  onSelect: (name: string) => void;
  onNew: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Card className="p-4 h-fit">
      <div className="font-display text-base font-semibold mb-3 flex items-center justify-between">
        <span className="flex items-center gap-2">
          <Folder size={16} className="text-primary" /> Directory
        </span>
        <button
          onClick={onNew}
          className="h-7 w-7 rounded-md hover:bg-surface-2 text-text-muted hover:text-text inline-flex items-center justify-center"
          aria-label="New folder"
        >
          <Plus size={14} />
        </button>
      </div>
      <ul className="space-y-1">
        {folders.map((f) => (
          <li
            key={f.id}
            className={cn(
              "group flex items-center justify-between px-3 h-9 rounded-lg text-sm cursor-pointer",
              activeFolder === f.name
                ? "bg-primary-soft text-primary"
                : "text-text-muted hover:text-text hover:bg-surface-2"
            )}
            onClick={() => onSelect(f.name)}
          >
            <span className="inline-flex items-center gap-2 truncate">
              {f.locked ? <Lock size={14} /> : <Folder size={14} />} {f.name}
            </span>
            <span className="inline-flex items-center gap-2">
              <span className="font-mono text-[11px] text-text-dim">{f.count}</span>
              {f.count === 0 && (
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!confirm(`Delete folder "${f.name}"?`)) return;
                    start(async () => {
                      await deleteDDFolder({ folderId: f.id });
                      router.refresh();
                    });
                  }}
                  disabled={pending}
                  className="opacity-0 group-hover:opacity-100 text-text-dim hover:text-danger"
                  aria-label="Delete folder"
                >
                  <Trash2 size={12} />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

// ────────────────────────────────────────────────────────────────────────────
//  Documents grid + uploader
// ────────────────────────────────────────────────────────────────────────────

function DocumentColumn({
  folder,
  documents,
  startupId,
  onChange,
}: {
  folder: DDFolderDTO | undefined;
  documents: DDDocumentDTO[];
  startupId: string;
  onChange: () => void;
}) {
  if (!folder) {
    return (
      <Card className="p-8 text-center text-text-muted text-sm">
        No folder selected.
      </Card>
    );
  }
  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="font-display text-3xl font-semibold flex items-center gap-2">
            {folder.name}
            {folder.locked && (
              <Badge tone="accent" className="font-mono text-[10px]">
                LOCKED
              </Badge>
            )}
          </h1>
          <p className="text-sm text-text-muted">
            {documents.length} file{documents.length === 1 ? "" : "s"} ·{" "}
            {documents.reduce((s, d) => s + d.viewCount, 0)} total views
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {documents.map((d) => (
          <DocCard key={d.id} doc={d} onChange={onChange} />
        ))}
      </div>

      <Uploader
        folder={folder.name}
        startupId={startupId}
        onUploaded={onChange}
        bulk
      />
    </div>
  );
}

function DocCard({ doc, onChange }: { doc: DDDocumentDTO; onChange: () => void }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  return (
    <Card className="p-4 hover:border-border-strong transition group">
      <div className="flex items-start justify-between">
        <DocIcon kind={doc.kind} />
        <button
          className="opacity-0 group-hover:opacity-100 text-text-dim hover:text-danger"
          onClick={() => {
            if (!confirm(`Delete "${doc.name}"? This removes it from storage.`)) return;
            start(async () => {
              await deleteDDDocument({ documentId: doc.id });
              onChange();
              router.refresh();
            });
          }}
          disabled={pending}
          aria-label="Delete"
        >
          <Trash2 size={14} />
        </button>
      </div>
      <div className="mt-3 text-sm font-medium break-all" title={doc.name}>
        {doc.name}
      </div>
      <div className="mt-1 font-mono text-[10px] text-text-dim">
        {humanSize(doc.sizeBytes)} · uploaded {new Date(doc.uploadedAt).toLocaleDateString()}
      </div>
      <div className="mt-3 flex flex-wrap gap-1">
        {doc.viewCount > 0 ? (
          <>
            <Badge tone="primary" className="font-mono text-[10px]">
              <Eye size={10} /> {doc.viewCount} view{doc.viewCount === 1 ? "" : "s"}
            </Badge>
            <Badge tone="accent" className="font-mono text-[10px]">
              {doc.uniqueViewers} unique
            </Badge>
          </>
        ) : (
          <Badge tone="neutral" className="font-mono text-[10px]">
            Not viewed yet
          </Badge>
        )}
      </div>
      <div className="mt-3 flex gap-2">
        <a
          href={`/api/dd-docs/${doc.id}?mode=view`}
          target="_blank"
          rel="noreferrer"
          className="flex-1 text-center h-8 rounded-md border border-border text-xs inline-flex items-center justify-center gap-1 hover:bg-surface-2"
        >
          <Eye size={12} /> View
        </a>
        <a
          href={`/api/dd-docs/${doc.id}?mode=download`}
          className="flex-1 text-center h-8 rounded-md border border-border text-xs inline-flex items-center justify-center gap-1 hover:bg-surface-2"
        >
          <Download size={12} /> Download
        </a>
      </div>
    </Card>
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

// Drag-and-drop multi-file uploader with progress + retry. Each file gets a
// presigned PUT URL, uploads directly, then confirms server-side. The bytes
// never traverse our Next.js server.
function Uploader({
  folder,
  startupId,
  onUploaded,
  bulk,
}: {
  folder: string;
  startupId: string;
  onUploaded: () => void;
  bulk?: boolean;
}) {
  type Job = {
    id: string;
    name: string;
    size: number;
    status: "queued" | "signing" | "uploading" | "confirming" | "done" | "error";
    progress: number;
    error?: string;
    documentId?: string;
  };
  const [jobs, setJobs] = useState<Job[]>([]);
  const [dragOver, setDragOver] = useState(false);

  function patch(id: string, fn: (j: Job) => Job) {
    setJobs((prev) => prev.map((j) => (j.id === id ? fn(j) : j)));
  }

  async function uploadOne(file: File, jobId: string) {
    patch(jobId, (j) => ({ ...j, status: "signing", progress: 0 }));
    try {
      const presign = await getDDUploadUrl({
        folder,
        filename: file.name,
        contentType: file.type || "application/octet-stream",
        sizeBytes: file.size,
      });
      patch(jobId, (j) => ({
        ...j,
        status: "uploading",
        documentId: presign.documentId,
      }));
      await xhrPut(presign.upload.url, file, presign.upload.headers, (pct) =>
        patch(jobId, (j) => ({ ...j, progress: pct }))
      );
      patch(jobId, (j) => ({ ...j, status: "confirming", progress: 100 }));
      await confirmDDUpload({ documentId: presign.documentId });
      patch(jobId, (j) => ({ ...j, status: "done" }));
      onUploaded();
    } catch (err) {
      patch(jobId, (j) => ({
        ...j,
        status: "error",
        error: err instanceof Error ? err.message : "Upload failed",
      }));
    }
  }

  async function intake(files: FileList | File[]) {
    const list = Array.from(files);
    const newJobs: Job[] = list.map((f) => ({
      id: crypto.randomUUID(),
      name: f.name,
      size: f.size,
      status: "queued",
      progress: 0,
    }));
    setJobs((prev) => [...prev, ...newJobs]);
    // Throttle to 3 concurrent uploads.
    const queue = list.map((f, i) => ({ file: f, jobId: newJobs[i].id }));
    const workers: Promise<void>[] = [];
    const CONCURRENCY = 3;
    for (let i = 0; i < CONCURRENCY; i++) {
      workers.push(
        (async () => {
          while (queue.length) {
            const next = queue.shift();
            if (!next) return;
            await uploadOne(next.file, next.jobId);
          }
        })()
      );
    }
    await Promise.all(workers);
  }

  return (
    <Card
      className={cn(
        "p-8 border-dashed transition",
        dragOver && "border-primary bg-primary/5"
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        if (e.dataTransfer.files?.length) intake(e.dataTransfer.files);
      }}
    >
      <div className="flex flex-col items-center text-center">
        <div className="h-12 w-12 rounded-full bg-bg-elevated border border-border flex items-center justify-center mb-3">
          <UploadCloud size={20} className="text-text-muted" />
        </div>
        <div className="font-display text-lg font-semibold">Secure Upload</div>
        <p className="text-sm text-text-muted mt-1">
          Drop files here or{" "}
          <label className="text-primary underline cursor-pointer">
            browse
            <input
              type="file"
              accept={ACCEPT}
              multiple={bulk}
              className="hidden"
              onChange={(e) => e.target.files && intake(e.target.files)}
            />
          </label>{" "}
          to encrypt &amp; vault.
        </p>
        <p className="text-xs font-mono text-text-dim mt-1">
          PDF, XLS, DOC, PPT, PNG, JPG · up to 500 MB · uploaded {startupId ? "" : ""} to your bucket
        </p>
      </div>

      {jobs.length > 0 && (
        <div className="mt-6 space-y-2">
          {jobs.map((j) => (
            <div key={j.id} className="rounded-lg border border-border bg-bg-elevated p-3">
              <div className="flex items-center justify-between gap-2">
                <div className="text-sm truncate">{j.name}</div>
                <div className="font-mono text-[10px] text-text-dim">
                  {humanSize(j.size)} · {j.status}
                </div>
              </div>
              {j.status === "uploading" && (
                <div className="mt-2 h-1.5 rounded bg-surface-2 overflow-hidden">
                  <div
                    className="h-full bg-primary transition-[width] duration-150"
                    style={{ width: `${j.progress}%` }}
                  />
                </div>
              )}
              {j.status === "error" && (
                <div className="mt-2 flex items-center justify-between gap-2">
                  <span className="text-xs text-danger">{j.error}</span>
                  <button
                    className="text-xs text-primary underline"
                    onClick={() =>
                      patch(j.id, (jj) => ({ ...jj, status: "queued", progress: 0, error: undefined }))
                    }
                  >
                    Retry
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}

// ────────────────────────────────────────────────────────────────────────────
//  Access rail
// ────────────────────────────────────────────────────────────────────────────

function AccessRail({
  pending,
  active,
  revoked,
  onToggle,
  onRevokeAll,
  onScope,
}: {
  pending: DDAccessDTO[];
  active: DDAccessDTO[];
  revoked: DDAccessDTO[];
  onToggle: (accessId: string, enabled: boolean) => Promise<void> | void;
  onRevokeAll: (userId: string) => Promise<void> | void;
  onScope: (a: DDAccessDTO) => void;
}) {
  return (
    <Card className="p-5 h-fit">
      <div className="flex items-center gap-2 mb-4">
        <KeyRound size={16} className="text-primary" />
        <h3 className="font-display text-base font-semibold">Access Control</h3>
      </div>

      {pending.length > 0 && (
        <>
          <div className="font-mono text-[10px] tracking-widest uppercase text-text-dim mb-2">
            Pending NDA ({pending.length})
          </div>
          <ul className="space-y-3 mb-5">
            {pending.map((p) => (
              <li key={p.id} className="rounded-xl border border-border bg-bg-elevated p-3">
                <div className="flex items-center gap-2 mb-2">
                  <Avatar name={p.name} size="sm" />
                  <div className="text-sm font-medium flex-1 truncate">{p.name}</div>
                </div>
                <div className="font-mono text-[10px] text-text-dim mb-2 truncate">
                  {p.email}
                </div>
                <Badge tone="warning" className="font-mono text-[10px]">
                  Awaiting signature
                </Badge>
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="font-mono text-[10px] tracking-widest uppercase text-text-dim mb-2">
        Active Vault Access ({active.length})
      </div>
      {active.length === 0 ? (
        <div className="text-xs text-text-muted">No active investors yet.</div>
      ) : (
        <ul className="space-y-3">
          {active.map((a) => (
            <AccessRow key={a.id} a={a} onToggle={onToggle} onScope={onScope} onRevokeAll={onRevokeAll} />
          ))}
        </ul>
      )}

      {revoked.length > 0 && (
        <>
          <div className="mt-5 font-mono text-[10px] tracking-widest uppercase text-text-dim mb-2">
            Revoked ({revoked.length})
          </div>
          <ul className="space-y-3">
            {revoked.map((a) => (
              <AccessRow key={a.id} a={a} onToggle={onToggle} onScope={onScope} onRevokeAll={onRevokeAll} />
            ))}
          </ul>
        </>
      )}
    </Card>
  );
}

function AccessRow({
  a,
  onToggle,
  onScope,
  onRevokeAll,
}: {
  a: DDAccessDTO;
  onToggle: (accessId: string, enabled: boolean) => Promise<void> | void;
  onScope: (a: DDAccessDTO) => void;
  onRevokeAll: (userId: string) => Promise<void> | void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <li>
      <div className="flex items-center gap-3">
        <Avatar name={a.name} src={a.avatarUrl} size="sm" />
        <div className="flex-1 min-w-0">
          <div
            className={cn(
              "text-sm font-medium truncate flex items-center gap-1",
              a.status === "revoked" && "line-through text-text-dim"
            )}
          >
            {a.name}
            {a.status === "active" && <VerifiedBadge size={11} tone="accent" />}
            {a.isFirm && (
              <Badge tone="primary" className="ml-1 font-mono text-[10px]">
                FIRM
              </Badge>
            )}
          </div>
          <div className="text-[11px] text-text-dim truncate">{a.subtitle}</div>
        </div>
        <Toggle on={a.status === "active"} onChange={(v) => onToggle(a.id, v)} />
        <button
          onClick={() => setOpen((o) => !o)}
          className="text-text-dim hover:text-text"
          aria-label="More"
        >
          <ChevronDown size={14} className={cn("transition", open && "rotate-180")} />
        </button>
      </div>
      {open && (
        <div className="mt-2 ml-11 space-y-2 text-xs text-text-muted">
          <div>
            Scope: {a.folders.length === 0 && a.documents.length === 0 ? "All folders" : a.folders.join(", ") || `${a.documents.length} docs`}
          </div>
          {a.expiresAt && <div>Expires: {new Date(a.expiresAt).toLocaleString()}</div>}
          {a.ndaSignedAt && <div>NDA signed: {new Date(a.ndaSignedAt).toLocaleString()}</div>}
          <div className="flex gap-2 pt-1">
            <button className="text-primary underline" onClick={() => onScope(a)}>
              Edit scope
            </button>
            <button
              className="text-danger underline"
              onClick={() => {
                if (confirm("Revoke ALL of this user's DD access?")) onRevokeAll(a.userId);
              }}
            >
              Revoke all
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function Toggle({ on, onChange }: { on: boolean; onChange: (v: boolean) => void }) {
  return (
    <button
      type="button"
      onClick={() => onChange(!on)}
      className={cn(
        "inline-flex h-5 w-9 rounded-full p-0.5 transition",
        on ? "bg-primary" : "bg-surface-2"
      )}
      aria-pressed={on}
    >
      <span
        className={cn(
          "block h-4 w-4 rounded-full bg-white transition",
          on ? "translate-x-4" : "translate-x-0"
        )}
      />
    </button>
  );
}

// ────────────────────────────────────────────────────────────────────────────
//  Activity log + heatmap
// ────────────────────────────────────────────────────────────────────────────

function ActivityPanel({ rows, heatmap }: { rows: ActivityRow[]; heatmap: HeatmapRow[] }) {
  const maxViews = Math.max(1, ...heatmap.map((h) => h.views));
  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4">
      <Card className="p-5">
        <div className="flex items-center justify-between mb-4">
          <h3 className="font-display text-base font-semibold flex items-center gap-2">
            <Clock size={16} className="text-primary" /> Activity Log
          </h3>
          <span className="text-xs font-mono text-text-dim">{rows.length} events</span>
        </div>
        {rows.length === 0 ? (
          <p className="text-sm text-text-muted">
            Investor activity will show up here once they start viewing your DD Room.
          </p>
        ) : (
          <div className="overflow-x-auto -mx-1">
            <table className="w-full text-sm">
              <thead className="text-[10px] font-mono uppercase text-text-dim">
                <tr>
                  <th className="text-left py-2 px-1">Who</th>
                  <th className="text-left py-2 px-1">Doc</th>
                  <th className="text-left py-2 px-1">Action</th>
                  <th className="text-left py-2 px-1">When</th>
                  <th className="text-left py-2 px-1">IP</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id} className="border-t border-border">
                    <td className="py-2 px-1">
                      <div className="font-medium">{r.user}</div>
                      <div className="text-[10px] text-text-dim">{r.email}</div>
                    </td>
                    <td className="py-2 px-1 max-w-[200px] truncate">{r.documentName}</td>
                    <td className="py-2 px-1">
                      <Badge tone={r.kind === "download" ? "accent" : "primary"} className="font-mono text-[10px]">
                        {r.kind === "download" ? <Download size={10} /> : <Eye size={10} />} {r.kind}
                      </Badge>
                    </td>
                    <td className="py-2 px-1 font-mono text-[11px] text-text-muted">{r.when}</td>
                    <td className="py-2 px-1 font-mono text-[10px] text-text-dim">{r.ip || "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card className="p-5">
        <h3 className="font-display text-base font-semibold mb-1">Most-viewed</h3>
        <p className="text-xs text-text-muted mb-4">
          Heat-map of investor attention. Signal where they're focused.
        </p>
        {heatmap.length === 0 ? (
          <p className="text-xs text-text-muted">No views yet.</p>
        ) : (
          <ul className="space-y-2">
            {heatmap.map((h) => (
              <li key={h.documentId} className="space-y-1">
                <div className="flex justify-between gap-2">
                  <span className="text-xs truncate">{h.name}</span>
                  <span className="font-mono text-[10px] text-text-dim">{h.views}</span>
                </div>
                <div className="h-1.5 rounded bg-surface-2 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-primary to-accent"
                    style={{ width: `${Math.round((h.views / maxViews) * 100)}%` }}
                  />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// ────────────────────────────────────────────────────────────────────────────
//  Modals
// ────────────────────────────────────────────────────────────────────────────

function ModalShell({
  title,
  onClose,
  children,
  footer,
  maxWidth = "max-w-md",
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: string;
}) {
  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <Card
        className={cn("w-full p-0 overflow-hidden", maxWidth)}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <h3 className="font-display text-lg font-semibold">{title}</h3>
          <button
            onClick={onClose}
            className="h-7 w-7 inline-flex items-center justify-center rounded-md text-text-muted hover:text-text hover:bg-surface-2"
          >
            <X size={16} />
          </button>
        </div>
        <div className="px-5 py-4 space-y-4">{children}</div>
        {footer && (
          <div className="px-5 py-4 border-t border-border bg-bg-elevated/30 flex justify-end gap-2">
            {footer}
          </div>
        )}
      </Card>
    </div>
  );
}

function NewFolderModal({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [name, setName] = useState("");
  const [locked, setLocked] = useState(false);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalShell
      title="New folder"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={pending || !name.trim()}
            onClick={() =>
              start(async () => {
                setError(null);
                try {
                  await createDDFolder({ name: name.trim(), locked });
                  onDone();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed");
                }
              })
            }
          >
            Create
          </Button>
        </>
      }
    >
      <Input
        placeholder="Folder name"
        value={name}
        onChange={(e) => setName(e.target.value)}
        autoFocus
      />
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={locked}
          onChange={(e) => setLocked(e.target.checked)}
        />
        Treat as locked (disable right-click + print in viewer)
      </label>
      {error && <div className="text-xs text-danger">{error}</div>}
    </ModalShell>
  );
}

function NdaTemplateModal({
  initial,
  fileUrl,
  version,
  onClose,
  onDone,
}: {
  initial: string;
  fileUrl: string;
  version: number;
  onClose: () => void;
  onDone: () => void;
}) {
  const [markdown, setMarkdown] = useState(initial);
  const [url, setUrl] = useState(fileUrl);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalShell
      title={`NDA template ${version ? `(v${version})` : ""}`}
      maxWidth="max-w-2xl"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={pending || (!markdown.trim() && !url.trim())}
            onClick={() =>
              start(async () => {
                setError(null);
                try {
                  await saveDDNdaTemplate({
                    markdown: markdown.trim() || undefined,
                    fileUrl: url.trim() || undefined,
                  });
                  onDone();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed");
                }
              })
            }
          >
            Save new version
          </Button>
        </>
      }
    >
      <p className="text-sm text-text-muted">
        Signed copy is generated as a PDF and stored with both parties&apos; metadata burned in.
        Provide either inline Markdown text or a hosted PDF URL.
      </p>
      <div>
        <div className="font-mono text-[10px] uppercase text-text-dim mb-1">Inline markdown</div>
        <Textarea
          value={markdown}
          onChange={(e) => setMarkdown(e.target.value)}
          placeholder="The Receiving Party agrees..."
          className="min-h-48"
        />
      </div>
      <div>
        <div className="font-mono text-[10px] uppercase text-text-dim mb-1">…or hosted PDF URL</div>
        <Input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://…/nda-template.pdf"
        />
      </div>
      {error && <div className="text-xs text-danger">{error}</div>}
    </ModalShell>
  );
}

function InviteModal({
  folders,
  onClose,
  onDone,
}: {
  folders: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [email, setEmail] = useState("");
  const [expiresAt, setExpiresAt] = useState<string>("");
  const [allFolders, setAllFolders] = useState(true);
  const [scopeFolders, setScopeFolders] = useState<string[]>([]);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalShell
      title="Invite investor"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={pending || !email.trim()}
            onClick={() =>
              start(async () => {
                setError(null);
                try {
                  await inviteDDAccess({
                    email: email.trim(),
                    expiresAt: expiresAt
                      ? new Date(expiresAt).toISOString()
                      : null,
                    folders: allFolders ? [] : scopeFolders,
                  });
                  onDone();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed");
                }
              })
            }
          >
            <Send size={14} /> Send invite
          </Button>
        </>
      }
    >
      <div>
        <div className="font-mono text-[10px] uppercase text-text-dim mb-1">Investor email</div>
        <Input
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="investor@firm.vc"
          autoFocus
        />
      </div>
      <div>
        <div className="font-mono text-[10px] uppercase text-text-dim mb-1">
          Access expires (optional)
        </div>
        <Input
          type="datetime-local"
          value={expiresAt}
          onChange={(e) => setExpiresAt(e.target.value)}
        />
      </div>
      <div>
        <div className="font-mono text-[10px] uppercase text-text-dim mb-2">Scope</div>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={allFolders}
            onChange={(e) => setAllFolders(e.target.checked)}
          />
          All folders
        </label>
        {!allFolders && (
          <div className="mt-2 grid grid-cols-2 gap-1">
            {folders.map((f) => (
              <label key={f} className="flex items-center gap-2 text-xs">
                <input
                  type="checkbox"
                  checked={scopeFolders.includes(f)}
                  onChange={(e) => {
                    setScopeFolders((prev) =>
                      e.target.checked ? [...prev, f] : prev.filter((x) => x !== f)
                    );
                  }}
                />
                {f}
              </label>
            ))}
          </div>
        )}
      </div>
      {error && <div className="text-xs text-danger">{error}</div>}
    </ModalShell>
  );
}

function ScopeModal({
  access,
  folders,
  onClose,
  onDone,
}: {
  access: DDAccessDTO;
  folders: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [allFolders, setAllFolders] = useState(
    access.folders.length === 0 && access.documents.length === 0
  );
  const [scopeFolders, setScopeFolders] = useState<string[]>(access.folders);
  const [expiresAt, setExpiresAt] = useState<string>(
    access.expiresAt ? new Date(access.expiresAt).toISOString().slice(0, 16) : ""
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <ModalShell
      title={`Edit scope · ${access.name}`}
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={pending}
            onClick={() =>
              start(async () => {
                setError(null);
                try {
                  await updateDDAccessScope({
                    accessId: access.id,
                    folders: allFolders ? [] : scopeFolders,
                    expiresAt: expiresAt ? new Date(expiresAt).toISOString() : null,
                  });
                  onDone();
                } catch (e) {
                  setError(e instanceof Error ? e.message : "Failed");
                }
              })
            }
          >
            Save
          </Button>
        </>
      }
    >
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={allFolders}
          onChange={(e) => setAllFolders(e.target.checked)}
        />
        All folders
      </label>
      {!allFolders && (
        <div className="grid grid-cols-2 gap-1">
          {folders.map((f) => (
            <label key={f} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                checked={scopeFolders.includes(f)}
                onChange={(e) => {
                  setScopeFolders((prev) =>
                    e.target.checked ? [...prev, f] : prev.filter((x) => x !== f)
                  );
                }}
              />
              {f}
            </label>
          ))}
        </div>
      )}
      <div>
        <div className="font-mono text-[10px] uppercase text-text-dim mb-1">
          Expires at (optional)
        </div>
        <Input
          type="datetime-local"
          value={expiresAt}
          onChange={(e) => setExpiresAt(e.target.value)}
        />
      </div>
      {error && <div className="text-xs text-danger">{error}</div>}
    </ModalShell>
  );
}

// ────────────────────────────────────────────────────────────────────────────
//  Utilities
// ────────────────────────────────────────────────────────────────────────────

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

function xhrPut(
  url: string,
  file: File,
  headers: Record<string, string>,
  onProgress: (pct: number) => void
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) resolve();
      else reject(new Error(`Upload failed (${xhr.status})`));
    };
    xhr.onerror = () => reject(new Error("Network error"));
    xhr.send(file);
  });
}
