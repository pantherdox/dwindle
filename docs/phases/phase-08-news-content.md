# Phase 8 — News & Editorial

> Solve the cold-start problem with curated startup news + in-house editorial.

## Goal
Even a brand-new account with no follows sees a feed worth scrolling. The News tab is fresh daily. The weekly newsletter goes out automatically.

## Why
PRD §12 explicitly calls out cold-start as a launch-killing risk. Editorial content gives the platform a daily reason to open the app even before the social graph exists. The funding ticker and weekly leaderboard are credibility signals for new users.

## Tasks

### 8.1 News ingestion
- [ ] RSS poller (cron, every 30min) for sources: TechCrunch, YourStory, Inc42, Reuters Tech, The Information, Crunchbase News
- [ ] Source registry in DB: `NewsSource { name, url, category, isActive }`
- [ ] Dedupe by URL + title fuzzy hash
- [ ] OG image scrape fallback for hero images

### 8.2 Funding ticker
- [ ] Daily cron: scrape Crunchbase free tier / Tracxn alternative for new funding rounds
- [ ] Manual override admin tool for press-release confirmations
- [ ] Show last 10 rounds in the marquee at top of News page

### 8.3 Weekly funding leaderboard
- [ ] Auto-aggregated from `FundingTicker` collection over previous 7 days
- [ ] Rank by amount raised
- [ ] Caching: pre-compute every Monday 00:00 UTC into a `WeeklyLeaderboard` doc

### 8.4 Editorial CMS
- [ ] Admin-only `/admin/editorial` with a markdown editor (use `tiptap` or `mdx-editor`)
- [ ] Fields: title, subtitle, hero image, body, tags, author, publishAt
- [ ] Draft / Scheduled / Published states
- [ ] Preview before publish

### 8.5 Newsletter
- [ ] Weekly digest assembled from: top 5 funding rounds, 1 editorial, 3 trending threads, 2 spotlight startups
- [ ] Use **Resend Audiences** + React Email templates
- [ ] User preferences: opt-in/out, frequency (weekly default)
- [ ] One-click unsubscribe (compliance)

### 8.6 Sector + geo filters
- [ ] Tags on every news item + editorial piece
- [ ] User can pin sectors of interest in `/settings/interests`; News page personalises by tag overlap
- [ ] "India" / "Global" toggles in PRD's design — wire to actual geo tag

### 8.7 Community spotlights
- [ ] Editor can promote a founder/investor profile to "Spotlight" status for a week
- [ ] Surfaced in feed for users who don't follow them yet
- [ ] Limit to one spotlight per role per week

## Acceptance criteria
- [ ] News page is never empty in a new environment after running `npm run seed:news`
- [ ] Funding ticker auto-refreshes on the client every 60s
- [ ] Weekly newsletter ships every Monday 09:00 IST; delivery rate ≥ 98%
- [ ] An editorial piece in Draft is invisible to non-admins (even by direct URL)
- [ ] Adding a sector to interests changes the News page order on the next visit

## Dependencies
- Phase 2 (`News`, `FundingTicker` models live)
- Resend account with verified sending domain

## Out of scope
- AI summarization of news (separate Phase 14.5 candidate)
- Comments on news articles (drives moderation cost; revisit after Phase 9)
- Paid premium newsletter tiers
