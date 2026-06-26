# Phase 3 — Realtime & Notifications

> Make the network feel alive: typing indicators, live AMA, instant reactions, push notifications.

## Goal
Messages deliver in under 500ms without refresh. AMA threads update in real time. Users get notified when something requires their attention (DM, interest, milestone proof, NDA request).

## Why
A social/diligence platform that requires a refresh feels dead. Founders need to know an investor expressed interest *now*. Investors need to know a milestone is verified *now*. Without notifications, daily-return retention collapses.

## Tasks

### 3.1 Choose transport
- [ ] Decision: **Pusher Channels** or **Ably** (managed, fastest path) vs. **self-hosted Socket.io** on a separate Node service
- [ ] Recommended: Pusher for v1 — cheap, presence channels work out of the box, no infra to run
- [ ] Add `PUSHER_*` env vars to `.env.local` and document in `README.md`

### 3.2 Server publishing
- [ ] Add `src/server/realtime/publish.ts` with `publishToUser(userId, event, payload)` and `publishToConversation(conversationId, ...)`
- [ ] Wire every Server Action that mutates user-visible state to publish:
  - `sendMessage` → `conversation:<id>:message`
  - `expressInterest` → `user:<founderId>:notification`
  - `acceptRequest` → `user:<otherId>:connection-accepted`
  - `vote` on community threads → `thread:<id>:score-changed`

### 3.3 Client subscription hook
- [ ] `useRealtimeChannel(channel, event, handler)` hook that connects on mount, cleans up on unmount
- [ ] Use React Server Components for initial paint, then hydrate with realtime patches

### 3.4 Messages live
- [ ] Replace static message list with realtime-patched list
- [ ] Typing indicator: send `conversation:<id>:typing` on input change (debounce 1s)
- [ ] Read receipts: client emits `read` event when message scrolls into view
- [ ] Presence: green/grey dot in conversation list driven by Pusher presence channel

### 3.5 Notifications
- [ ] New collection: `Notification { user, type, payload, readAt }`
- [ ] In-app: bell icon in topbar shows unread count; popover lists last 20
- [ ] Email: send via Resend for: new connection request, DM after 1h offline, interest expressed in your startup, milestone proof verified by an investor
- [ ] Per-user notification preferences page (in-app on/off, email digest frequency)

### 3.6 AMA live
- [ ] AMA threads have `amaEndsAt`; new comments push to all viewers
- [ ] "X people watching" counter from presence channel

### 3.7 Push notifications (web)
- [ ] Add Service Worker + Web Push subscription flow
- [ ] Send pushes for: incoming DM when tab is closed, interest expressed in a startup you own

## Acceptance criteria
- [ ] Two browsers logged in as two users — sending a message from one renders in the other within 500ms
- [ ] Closing the message tab and getting a DM produces a web push notification
- [ ] The investor on the receiving end of "Express Interest" sees a bell badge appear without refresh
- [ ] Bell popover paginates and persists `readAt`

## Dependencies
- Phase 2 (Server Actions emit the realtime events)
- Pusher / Ably account
- Resend (or SES) for transactional email

## Out of scope
- Native push (iOS/Android) — Phase 11
- AI-assisted notification summarization
- Voice/video calling
