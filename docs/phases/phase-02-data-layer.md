# Phase 2 — Data Layer

> Replace every mock import with real Mongo reads and Server Actions.

## Goal
Every page renders from MongoDB. Every CTA writes to MongoDB. The `src/lib/mock/*` folder is deleted.

## Why
Phase 1 shipped pixel-faithful UI against in-memory mocks so designs could be validated fast. Without this phase, nothing is real — no signup actually changes what a user sees on `/home`, no "Express Interest" click is recorded, the investor view is hardcoded to one person. This phase converts the scaffold into a working product.

## Tasks

### 2.1 Session-aware layout
- [ ] Replace `currentUser` mock import in `src/app/(app)/layout.tsx` with `await auth()` from `src/lib/auth.ts`
- [ ] Redirect unauthenticated users in the `(app)` group to `/login` via middleware
- [ ] Make the sidebar/topbar pull `name`, `role`, `avatarUrl`, `verified` from the session

### 2.2 Server Actions infra
- [ ] Create `src/server/actions/` with one file per domain (posts, startups, interests, messages, threads)
- [ ] Add a `withAuth(action)` wrapper that asserts session and injects `userId`
- [ ] Add Zod schemas for every input — never trust client payloads

### 2.3 Home feed
- [ ] `getFeedPosts({ userId, role })` — role-weighted ranking (investors see more startup updates, lawyers see more legal-tagged content)
- [ ] `createPost({ content, mediaUrl?, hashtags[] })` Server Action wired to the composer
- [ ] `toggleReaction({ postId, kind })` — increments `Post.reactionsCount` atomically
- [ ] `addComment({ postId, content })`
- [ ] Pagination via cursor (use `createdAt` + `_id`)

### 2.4 Investor home
- [ ] `getDealKanban({ investorId })` — groups `Interest` docs by status
- [ ] `setInterestStatus({ startupId, status })` Server Action
- [ ] `getNewDealFlow({ investorId })` — startups created in last 14d matching investor's sector preferences

### 2.5 Explore
- [ ] `listStartups({ sector?, stage?, geography?, q?, page })` with Mongo `$text` index on `name`/`tagline`
- [ ] `listProfessionals({ role: 'lawyer'|'ca', specialization?, q?, page })`
- [ ] Index: `Startup({ visibility: 1, sector: 1, stage: 1 })`

### 2.6 Startup detail
- [ ] `getStartup(id)` with founder population
- [ ] `expressInterest(startupId)` — creates `Interest` doc, increments `Startup.interestedCount`
- [ ] `saveStartup(startupId)` — separate `Save` collection or `User.savedStartups`
- [ ] Track views: `incrementStartupView(id)` on detail page load (with per-user dedupe in last 24h)

### 2.7 My Startup
- [ ] `getOwnStartup(userId)` — first startup where `owner == userId`
- [ ] `addMilestone(input)` / `updateMilestone(id, patch)` / `attachMilestoneProof(id, fileUrl)`
- [ ] Auto-recompute "X of Y hit" from milestone statuses

### 2.8 Messages
- [ ] `getConversations(userId)` — sorted by `lastMessageAt`
- [ ] `getMessages(conversationId, { before })` — paginated
- [ ] `sendMessage({ conversationId, content, attachment? })`
- [ ] `requestConnection(toUserId)` creates conversation with `requestPending: true`
- [ ] `acceptRequest(conversationId)` / `declineRequest(conversationId)`

### 2.9 Community
- [ ] `listThreads({ board, sort: 'hot'|'new'|'top' })`
- [ ] `createThread`, `vote(threadId, dir)`, `addComment`
- [ ] Hot ranking formula: `score / pow(ageHours + 2, 1.5)`

### 2.10 News
- [ ] `listNews({ category? })` from `News` collection
- [ ] Seed script `npm run seed:news` populates 50 starter articles + ticker items (so the page isn't empty in fresh environments)

### 2.11 Avatars + initial seed
- [ ] Add a `npm run seed` script that creates 10 demo users (one per role) + 5 startups + a few posts — useful for new dev environments

### 2.12 Loading & error states
- [ ] Add `loading.tsx` for each route segment
- [ ] Add `error.tsx` for each segment with a friendly retry CTA

## Acceptance criteria
- [ ] `src/lib/mock/` is deleted
- [ ] Signup → login → create post → see post on home → another user reacts → see updated count, all real
- [ ] An investor account sees the kanban view; a founder account sees the feed view; switching roles in DB updates the UI without code changes
- [ ] No page reads more than ~20 documents per render (verified by adding `mongoose.set('debug', true)` in dev)

## Dependencies
- Phase 1 (this is the next step)
- MongoDB Atlas is already wired

## Out of scope
- Real-time updates (Phase 3)
- File upload for media — keep `mediaUrl` as a text input for now; uploads land in Phase 5
- Search relevance tuning (Phase 10)
