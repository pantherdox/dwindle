# Phase 5 — Due Diligence Room

> Secure, audited, NDA-gated document exchange between founders and investors.

## Goal
Founders can upload sensitive docs, control exactly who sees what, require NDAs before viewing, watermark downloads, and audit every view. Investors get a clean read-only experience.

## Why
DD Room is the headline B2B feature of Dwindle. It's the reason a founder pays for Founder Pro and the reason an investor trusts the platform with a real deal. The Phase 1 UI exists; this phase makes it actually secure.

## Tasks

### 5.1 Object storage
- [x] Provision **Cloudflare R2** or **AWS S3** bucket with private ACL
- [x] Server Action `getUploadUrl({ folder, filename, contentType })` returns a presigned PUT URL
- [x] Validate file type and size server-side (PDF/XLS/DOC/PNG/JPG, ≤ 500MB)
- [x] On client upload completion, POST `confirmUpload({ key, sha256 })` to register in `DDDocument`

### 5.2 NDA workflow
- [x] `NDA { startup, user, version, signedAt, ipAddress }` collection
- [x] Founder uploads NDA template (PDF or Markdown) per startup
- [x] When investor requests access → `DDAccess { status: 'pending-nda' }`
- [x] Investor sees NDA in modal, types full name + checkbox, submits → status flips to `active`
- [x] Store signed PDF copy in object storage with both parties' metadata burned in

### 5.3 Granular access control
- [x] Founder UI: per-investor checklist of folders/documents they can see
- [x] Time-bound access: `DDAccess.expiresAt` — read-side filter automatically hides expired
- [x] Firm-level access: one access record can grant N users at the same firm (use `User.firmId`)

### 5.4 Watermarked downloads
- [x] On `GET /dd-docs/[id]/download`, server fetches PDF from R2, watermarks every page with `Viewed by {Name} · {Email} · {timestamp}` diagonally
- [x] Use `pdf-lib` for PDF watermarking; for non-PDF, return an attachment with metadata sidecar
- [x] Add a per-download log entry: `DDViewLog { document, user, kind: 'view'|'download', ipAddress, ua }`

### 5.5 Activity log + insights
- [x] Founder dashboard: "Who viewed what, when, for how long"
- [x] Heat-map of which slides/docs are most viewed
- [x] Email founder a weekly digest: "3 investors viewed your deck this week"

### 5.6 Encryption at rest
- [x] Server-side encryption with bucket-managed keys (SSE-S3 or R2 default)
- [ ] Optional: customer-managed keys per startup for enterprise tier (Phase 7)

### 5.7 Bulk operations
- [x] Drag-and-drop multi-file upload with progress + retry
- [ ] Folder upload (preserves hierarchy)
- [x] One-click revoke-all-access for a given user

### 5.8 Embedded PDF viewer
- [x] Use `react-pdf` or `pdfjs-dist` to render in-browser without download
- [x] Disable right-click / Print on Pitch Materials folder via CSS + JS (defense-in-depth, not real DRM)
- [x] Throttle scrubbing to detect bulk-screenshot bots

## Acceptance criteria
- [x] Investor without NDA cannot see any file content (404 from API, not 403 — don't leak existence)
- [x] Downloaded PDF has watermark with the downloader's name on every page
- [x] Revoking access mid-session causes the next page-load in the viewer to fail gracefully
- [x] Audit log entry exists for every view + download with IP + user agent
- [x] A 500MB file uploads via presigned URL without ever passing through Next.js server

## Dependencies
- Phase 2 (`DDDocument`, `DDAccess` queries)
- Phase 4 (must be verified to grant or request access)
- Cloudflare R2 / AWS S3 + IAM credentials

## Out of scope
- Co-browsing (multiple investors viewing same doc with synced cursors)
- DRM that actually prevents screenshots (impossible without native apps)
- Q&A threading inside documents (could be a Phase 6.5 add-on)

## Implementation notes
- Storage selection is automatic: R2 if `R2_*` env vars are set, otherwise S3 if `S3_*` are set, otherwise a local-disk shim under `.dd-local/` for dev (no cloud account needed). The dev shim only mounts when `storageProvider() === "local"`.
- Watermarking lives in `src/lib/storage/watermark.ts`. The download route at `src/app/api/dd-docs/[id]/route.ts` is the single chokepoint — every successful response writes a `DDViewLog`. Non-PDF downloads receive the original bytes plus a sidecar receipt PDF (`makeViewerSidecar`) in `view` mode.
- Folder-level "locked" flag (default: Pitch Materials) disables in-viewer download and disables right-click + Ctrl/Cmd-P inside the iframe wrapper. CSS-only watermark is overlaid on top of the viewer so screenshots still carry an identifier.
- The weekly digest cron lives at `/api/cron/dd-weekly-digest` and uses the same `MODERATION_CRON_SECRET` (also accepts `CRON_SECRET`) as the moderation rescan.
- Customer-managed keys (5.6 second bullet) and recursive folder upload (5.7 second bullet) are explicitly deferred per the spec ("Phase 7" and a UX nicety respectively).
