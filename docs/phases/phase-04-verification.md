# Phase 4 — Verification & Trust

> The verified badge has to mean something. KYC, regulator cross-checks, and a moderation pipeline.

## Goal
Every role has a documented verification flow that produces the blue/green checkmark seen in designs. Fake accounts are caught at signup; bad actors are removed via reporting.

## Why
PRD §7 lists this as a launch requirement. An investor will not transact with a "founder" they cannot trust is real. A founder will not share a cap table with an unverified "investor". The network value is gated on this layer working.

## Tasks

### 4.1 Verification model
- [ ] Extend `User` with `verification: { status, level, submittedAt, reviewedAt, reviewedBy, docs: [{type, url}] }`
- [ ] Status enum: `none | pending | verified | rejected`
- [ ] Level enum: `basic | enhanced` (enhanced = enables DD Room participation, accepting payments, etc.)

### 4.2 Founder verification
- [ ] Upload incorporation certificate
- [ ] Enter DPIIT recognition number (India) or equivalent
- [ ] Enter GST/EIN
- [ ] Auto-call DPIIT public API for cross-check (when available); otherwise queue for manual review

### 4.3 Investor verification
- [ ] Integrate **Persona** or **Onfido** for KYC + accreditation
- [ ] Capture investor type (Angel / VC / Syndicate / Family Office)
- [ ] LinkedIn OAuth check — pull title, current company
- [ ] AngelList profile URL field with public-scrape verification

### 4.4 Lawyer verification
- [ ] Bar Council registration number + state
- [ ] Manual check against state bar database (build admin tool to one-click verify)
- [ ] Bar certificate upload as backup proof

### 4.5 CA verification
- [ ] ICAI membership number
- [ ] ICAI public lookup URL stored for re-check
- [ ] Practice certificate upload

### 4.6 Admin review console
- [ ] Internal-only route `/admin/verification` (gated by `user.role === 'admin'` flag)
- [ ] Queue of pending submissions with side-by-side doc viewer
- [ ] One-click Approve / Reject + reason
- [ ] Audit log of every admin action

### 4.7 Fraud reporting
- [ ] "Report" button on every profile, post, and DM
- [ ] `Report { reporter, target, reason, status }` collection
- [ ] Admin queue at `/admin/reports`
- [ ] Auto-shadow-ban after N reports from distinct users (configurable threshold)

### 4.8 AI-assisted moderation
- [ ] Run OpenAI moderation API on every post + thread before insert
- [ ] Flag, don't block (false positives kill UX) — admin gets a "flagged content" queue
- [ ] Cron job: re-scan top trending content daily

### 4.9 UI surfaces
- [ ] Verification status banner on user's own profile prompting them to complete it
- [ ] Verified badge logic across the app reads from `user.verification.status === 'verified'`
- [ ] Settings → Verification page shows status, next steps, and review ETA

## Acceptance criteria
- [ ] A new investor cannot Express Interest until KYC is complete (soft block with CTA, not a 403)
- [ ] A founder cannot publish a Public listing until verified (Unlisted is allowed pre-verification)
- [ ] An admin can verify a Bar Council registration in under 60 seconds
- [ ] Reporting a profile 3+ times shadow-bans it from feed surfacing within 1 minute

## Dependencies
- Phase 2 (User mutations + admin routes)
- Persona/Onfido account
- LinkedIn OAuth app

## Out of scope
- Continuous re-KYC (annual re-verification — Phase 12)
- Investor accreditation for non-India/US jurisdictions
- Background-check integration (e.g. Checkr) — not needed at this stage
