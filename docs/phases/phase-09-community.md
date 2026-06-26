# Phase 9 — Community & Moderation

> Topic boards, AMAs, polls, voting, role flair, and the moderation pipeline keeping it sane.

## Goal
Daily-active founders, investors, lawyers, and CAs return to Dwindle for the conversation, not just the deals. Threads are voted on, AMAs go live, polls run, and spam never gets past page 1.

## Why
Reddit-style forums are the strongest daily-retention pattern for vertical professional networks (StackOverflow, Hacker News, Indie Hackers). Without this layer, Dwindle is a transactional tool people open weekly, not daily.

## Tasks

### 9.1 Full thread CRUD
- [ ] `createThread({ board, kind, title, body })` Server Action with Zod validation
- [ ] Markdown body with safe rendering (`react-markdown` + `rehype-sanitize`)
- [ ] Thread types: Discussion, Question, AMA, Poll
- [ ] Edit window: 15 minutes after post; edits beyond that leave an "edited" indicator

### 9.2 Voting + Hot ranking
- [ ] `Vote { thread, user, dir: 1|-1 }` collection — unique on (thread, user)
- [ ] Recompute `Thread.score` on each vote: `upvotes - downvotes`
- [ ] Hot rank: `score / pow(ageHours + 2, 1.5)`
- [ ] Trending recompute every 5 minutes via cron

### 9.3 Comments + threading
- [ ] `Comment { thread, parent?, author, body, score }` — supports up to 3 levels of nesting (Reddit-style)
- [ ] Per-comment voting
- [ ] Collapse + expand subthreads

### 9.4 AMA mode
- [ ] When `kind === 'ama'`, AMA banner shows with countdown to `amaEndsAt`
- [ ] Host (thread author) gets a "Host" badge on their comments
- [ ] Only host can answer top-level comments during the AMA window — others can still upvote questions
- [ ] After window ends, full open thread

### 9.5 Polls
- [ ] `Poll { thread, options: [{label, votes}], closesAt, allowMulti }`
- [ ] Real-time vote counts via Phase 3 channel
- [ ] Visualised bars in-line with thread

### 9.6 Role flair
- [ ] Author's role badge (Founder/Investor/Lawyer/CA) shows next to name on every thread + comment
- [ ] Verified badge if applicable
- [ ] Filter board view to "Verified only" toggle

### 9.7 Moderation tools
- [ ] Per-board moderators (admins can promote users)
- [ ] Actions: lock thread, pin to top, remove, ban user from board, shadow-ban
- [ ] All actions logged in `ModerationLog`
- [ ] Auto-moderation rules (regex patterns) configurable in admin UI

### 9.8 AI spam filter
- [ ] On every new thread/comment, run a cheap classifier (OpenAI moderation API + keyword heuristics)
- [ ] Score above threshold → goes to mod queue instead of public feed
- [ ] False-positive feedback loop: mod approval whitelists the user for N days

### 9.9 Notifications
- [ ] User opt-in to follow threads (notification on new comment)
- [ ] AMA hosts get a digest 1h before going live
- [ ] @-mentions parse and notify (uses Phase 3 notification system)

### 9.10 Search within community
- [ ] Mongo Atlas text index on `Thread.title + Thread.body`
- [ ] Filter by board, role of author, has-accepted-answer

## Acceptance criteria
- [ ] 1,000 simultaneous voters on a single thread don't slow other pages (atomic `$inc`, not race-prone reads)
- [ ] An AMA host can answer 50 questions in an hour without the page locking up
- [ ] A spammer posting 20 threads in 5 minutes gets shadow-banned automatically
- [ ] @mention to a non-existent user fails silently (no leak of valid usernames)

## Dependencies
- Phase 2 (`Thread`, `Comment`, `Vote` models)
- Phase 3 (live AMA, poll counts)
- Phase 4 (role flair = verified status)

## Out of scope
- Long-form newsletters by users (Substack-style) — different content model
- DMs spawned from comment replies — already exists in Phase 1 messages
- Crypto-based reputation/tokens
