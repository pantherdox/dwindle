# Phase 12 — Security, Privacy & Compliance

> Harden everything an attacker or auditor would look at. Get the legal posture ready for enterprise + global users.

## Goal
Pass a third-party penetration test, satisfy GDPR + India DPDP, hit WCAG 2.1 AA, and be SOC 2 Type II ready (audit window kicks off after).

## Why
The PRD lists 99.9% availability, SOC 2 roadmap, GDPR + India data localization, WCAG 2.1 AA, and end-to-end encryption for DMs as non-negotiable. Enterprise tier (VC firms, law firms) won't sign without these. Without compliance, the whole consultant marketplace is legally fragile.

## Tasks

### 12.1 Application security
- [ ] CSP, HSTS, X-Frame-Options, Referrer-Policy headers via `next.config.ts` + middleware
- [ ] CSRF protection on every Server Action (NextAuth handles for auth routes; verify for custom)
- [ ] Rate limiting via **Upstash Ratelimit** or **Vercel KV** — per-IP + per-user buckets
- [ ] Input validation: every Server Action takes a Zod schema — already convention from Phase 2
- [ ] Output encoding: never `dangerouslySetInnerHTML` without `rehype-sanitize` (community markdown)
- [ ] Audit dependencies weekly via `npm audit` + Snyk

### 12.2 Authentication hardening
- [ ] Optional 2FA via TOTP (Authenticator apps) — required for admin accounts
- [ ] Session rotation on password change / 2FA enable
- [ ] Lockout after 10 failed login attempts (15-minute cooldown)
- [ ] Magic link sign-in as a passwordless option
- [ ] OAuth providers (Google, LinkedIn) with PKCE

### 12.3 Encryption
- [ ] **TLS 1.3** everywhere (Vercel/host default; verify with `testssl.sh`)
- [ ] **End-to-end encryption for DMs**: client-side encrypt with libsodium, server stores ciphertext only. Trade-off: search inside DMs becomes impossible — accept it.
- [ ] **Field-level encryption** for sensitive PII (KYC docs, bank details) via MongoDB CSFLE
- [ ] DD Room object storage: SSE + per-tenant KMS key for Enterprise tier

### 12.4 Privacy by design
- [ ] Privacy policy + terms of service at `/legal/privacy` and `/legal/terms` (drafted with counsel)
- [ ] Cookie banner with granular consent (essential / analytics / marketing) — drives Phase 14 analytics gating
- [ ] **Data subject rights** endpoints:
  - `/api/me/export` — full data export as JSON ZIP
  - `/api/me/delete` — soft-delete with 30-day grace period, then hard-delete
- [ ] Soft delete on every collection (`deletedAt`) to support GDPR right-to-erasure cleanly

### 12.5 Data residency
- [ ] India users → Mongo Atlas cluster in Mumbai region
- [ ] EU users → Mongo Atlas cluster in Frankfurt
- [ ] Multi-region routing in middleware based on user's billing country
- [ ] Data export tooling per region for audits

### 12.6 Accessibility (WCAG 2.1 AA)
- [ ] Run **axe-core** in CI on every PR (fail on new violations)
- [ ] Keyboard nav for every interactive element (focus rings already in design system)
- [ ] Color contrast audit on the dark theme (some `text-text-dim` combos may fail — fix)
- [ ] Screen reader pass: `aria-label`, `role`, live regions for realtime updates
- [ ] Reduced-motion support (`prefers-reduced-motion` disables AMA pulses, typing dots)

### 12.7 SOC 2 prep
- [ ] Adopt **Vanta** or **Drata** to track controls
- [ ] Documented policies: incident response, access management, change management, vendor management
- [ ] Quarterly access reviews
- [ ] Encrypted laptop policy + MDM for all employees
- [ ] Background checks for all team members
- [ ] Yearly third-party pentest (Cobalt, NCC, etc.) — first one before launch

### 12.8 Logging + audit
- [ ] Centralized logging: every auth event, every admin action, every payment event
- [ ] **PII redaction** in logs (no emails, no bodies of DMs)
- [ ] Logs retained 1 year (compliance) but encrypted at rest
- [ ] Tamper-evident audit log for compliance-critical events (NDA signing, DD access grants)

### 12.9 Incident response
- [ ] On-call rotation with PagerDuty
- [ ] Public status page (`status.dwindle.io`) auto-driven by monitoring
- [ ] Breach notification SLAs documented per jurisdiction (72h GDPR, 72h India DPDP)
- [ ] Annual incident response tabletop

## Acceptance criteria
- [ ] All OWASP Top 10 categories addressed and documented
- [ ] Lighthouse Accessibility score ≥ 95 on every public page
- [ ] Pentest closes with zero critical, zero high
- [ ] Data export request fulfilled in <5 minutes
- [ ] EU user's data never crosses to non-EU region (verified via DB query logs)

## Dependencies
- All prior phases (security applies to everything that exists)
- Counsel for policy drafts
- Vanta/Drata + Cobalt/NCC engagements

## Out of scope
- ISO 27001 (separate, after SOC 2 lands)
- HIPAA / PCI Level 1 (not the business)
- Government / defense compliance (FedRAMP)
