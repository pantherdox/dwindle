# Phase 10 — Search & Personalization

> Global search across startups, people, posts, news, and threads. Personalized feed ranking by role + interests.

## Goal
The search bar in the topbar (currently decorative) returns relevant results across every content type in under 200ms. The home feed shows you what *you* care about, not the same thing as everyone else.

## Why
Once the platform crosses ~1,000 startups and ~10,000 users (PRD 6-month target), browsing breaks. Search is how investors find a needle-in-haystack thesis match, and personalization is what makes a daily check-in worth doing.

## Tasks

### 10.1 Choose search backend
- [ ] Option A: **MongoDB Atlas Search** (zero new infra, same DB) — recommended
- [ ] Option B: **Meilisearch** self-hosted (better relevance, separate service)
- [ ] Recommended path: start with Atlas Search; migrate to Meilisearch only if relevance becomes painful

### 10.2 Index definitions
- [ ] `startups` index: name, tagline, sector, stage, geography (weighted: name × 4, tagline × 2, others × 1)
- [ ] `users` index: name, headline, firm, role
- [ ] `posts` index: content, hashtags (90-day rolling window)
- [ ] `threads` index: title, body, board
- [ ] `news` index: title, summary, tags

### 10.3 Global search UI
- [ ] Wire the topbar input — debounced 200ms, opens a results popover with grouped sections
- [ ] Keyboard nav (↑/↓/Enter/Esc)
- [ ] `⌘K` / `Ctrl+K` shortcut
- [ ] Dedicated `/search?q=...` page for "see all results"

### 10.4 Filtered search
- [ ] Explore page filters wire to search query: sector, stage, geography, "verified only", "raising now"
- [ ] Saved searches per user (Investor Pro feature)
- [ ] Deal alerts: email whenever a new startup matches a saved search (uses Phase 3 notifications)

### 10.5 Feed personalization
- [ ] Implicit signals: posts you reacted to, profiles you visited, sectors you searched
- [ ] Explicit signals: pinned sectors, followed users/startups
- [ ] Ranking formula in `src/server/feed/rank.ts`:
  - role weight (investor sees more deal flow, lawyer sees more legal content)
  - recency decay
  - author relevance (followed > co-investor > stranger)
  - engagement floor (filter out posts with 0 reactions after 24h)
- [ ] A/B test framework hook (Phase 14)

### 10.6 Recommendations
- [ ] "Investors to Watch" right-rail — currently mocked; should be:
  - investors active in your sector
  - investors who backed similar startups
  - co-investors of investors you already follow
- [ ] "Startups for you" panel on investor home
- [ ] "Professionals you might need" — based on your startup's stage (idea = need incorporation; Series A = need term sheet review)

### 10.7 Discoverability of new users
- [ ] New users get a 14-day "fresh" boost in search so they're visible to early adopters
- [ ] Onboarding flow asks for 3 sectors of interest → seeds the personalization model

### 10.8 Empty-state UX
- [ ] If search returns 0 results, suggest related queries (use prefix expansion)
- [ ] If feed has nothing personalized yet, show curated News (Phase 8) + Trending threads (Phase 9)

## Acceptance criteria
- [ ] Typing in topbar shows first results in <200ms (p95)
- [ ] Personalized home feed has ≥30% different ordering between a founder and an investor with the same follow graph
- [ ] Saved search → new matching startup → email + bell notification within 5 minutes
- [ ] Search query for an exact startup name returns it as the #1 result
- [ ] Search results respect visibility rules (Investor-only / Unlisted startups don't leak)

## Dependencies
- Phase 2 (all canonical data is in Mongo)
- Phase 3 (deal alert notifications)

## Out of scope
- Semantic / vector search — Phase 14 candidate
- Search across DD Room contents (intentional — privacy)
- Federated search across external sources (LinkedIn, Crunchbase)
