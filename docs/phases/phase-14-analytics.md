# Phase 14 — Analytics & Growth

> Instrument every meaningful action, surface the PRD KPIs in a live dashboard, and run experiments responsibly.

## Goal
We can answer at any moment: How many MAUs? What's our signup → first-post conversion? Which onboarding step loses people? Which feature drives Pro upgrades? Which startup listings convert "Express Interest" highest?

## Why
PRD §11 lists 7 KPIs we need to hit (10k → 75k users, 500 → 5k listings, NPS > 40 → 55). Without instrumentation, we're guessing. With it, every team decision is driven by what the data says, not what we believe.

## Tasks

### 14.1 Analytics platform
- [ ] **PostHog** (recommended — self-host option, session recordings, feature flags, A/B testing in one tool)
- [ ] Alt: Mixpanel + LaunchDarkly + FullStory — three tools, three bills
- [ ] Strict cookie consent gating (see Phase 12.4 cookie banner)
- [ ] Event taxonomy doc in `docs/analytics-events.md` — every event name + payload schema

### 14.2 Core events
Track at minimum:
- [ ] `auth.signup_started` (with `role` param)
- [ ] `auth.signup_completed`
- [ ] `auth.login_succeeded` / `auth.login_failed`
- [ ] `onboarding.role_selected`
- [ ] `onboarding.verification_started` / `_completed`
- [ ] `post.created` / `post.reacted` / `post.commented`
- [ ] `startup.listing_created` / `listing_viewed`
- [ ] `interest.expressed` / `interest.status_changed`
- [ ] `dd.access_requested` / `_granted` / `_revoked`
- [ ] `dd.doc_viewed` / `_downloaded`
- [ ] `message.sent` / `connection_requested` / `_accepted`
- [ ] `booking.created` / `_completed` / `_disputed`
- [ ] `subscription.viewed` / `_started` / `_cancelled`
- [ ] `paywall.gate_hit` (which feature, which plan was required)

### 14.3 KPI dashboards
Build one dashboard per PRD KPI:
- [ ] Registered users (cumulative, w/w growth, by role)
- [ ] Active startup listings (Public / Investor-only split)
- [ ] Investor profiles (by stage focus, by sector focus)
- [ ] Pro subscriptions (MRR, ARR, churn)
- [ ] Consultant bookings via platform (GMV, take-rate)
- [ ] MAU / DAU / DAU-to-MAU ratio
- [ ] NPS — quarterly in-app survey
- [ ] Funnel: visitor → signup → role-selected → verified → first-action (post / interest / listing)

### 14.4 Cohort + retention
- [ ] Day-1 / Day-7 / Day-30 retention by signup cohort
- [ ] Retention curves segmented by role (founder vs investor vs lawyer vs CA likely look very different)
- [ ] Identify the "magic moment" (typically X actions in first Y days that predict long-term retention)

### 14.5 A/B testing
- [ ] Feature flag every risky launch via PostHog Flags / GrowthBook
- [ ] Documented experiment template: hypothesis, primary metric, guardrail metrics, MDE, sample size, decision criteria
- [ ] Mandatory pre-registration in a `docs/experiments/` folder
- [ ] Post-mortem on every shipped experiment, win or lose

### 14.6 Session recordings
- [ ] PostHog session replay enabled for new users only (drop-off diagnosis)
- [ ] Mask all PII fields (DD docs, DM input, payment forms)
- [ ] Privacy policy disclosure (Phase 12)

### 14.7 NPS + qualitative
- [ ] Quarterly in-app NPS popup (1 per quarter, dismissable)
- [ ] Free-text follow-up sent to detractors (≤6) via support email
- [ ] Win/loss interviews for cancelled Pro subscribers (manual; one PM per week)

### 14.8 Growth loops instrumentation
- [ ] **Referral program**: unique invite code per user, +30 days Pro for both sides on conversion
- [ ] **Public profile SEO**: indexable startup + professional pages with structured data (JSON-LD)
- [ ] **Embeddable badges**: "Backed on Dwindle" / "Verified Founder on Dwindle" for external sites — track click-through
- [ ] **Open Graph cards**: every shareable page generates a good preview (uses Phase 1 design tokens)

### 14.9 Reverse-ETL to the team
- [ ] Daily Slack digest: signups, post count, top thread, GMV
- [ ] Weekly: cohort retention chart, plan conversion rate
- [ ] Anomaly detection: page if any KPI deviates >2σ from 30-day baseline

## Acceptance criteria
- [ ] Every PRD KPI has a live dashboard tile updating within 15 minutes of underlying event
- [ ] An experiment can be configured, launched, monitored, and ended without engineering involvement (after initial setup)
- [ ] Session recordings respect every PII masking rule on every page
- [ ] Daily Slack digest delivers to #growth at 09:00 IST without manual run

## Dependencies
- Phase 12 (cookie consent gating + PII masking rules)
- Phase 13 (PostHog ingestion endpoints in prod)
- PostHog account (cloud or self-hosted)

## Out of scope
- Marketing attribution beyond first-touch (multi-touch attribution = separate project)
- Predictive churn models (worth doing only after ~6 months of data)
- BI tool with finance integration (Hex/Mode) — overkill until revenue is meaningful
