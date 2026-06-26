# Dwindle

The operating system for the startup ecosystem — founders, investors, lawyers, and chartered accountants in one verified, role-aware network.

> See [`dwindle_prd.md`](./dwindle_prd.md) for the full product spec.

---

## Status

**Phase 1 — MVP scaffold complete.** Every page in the PRD renders with design-faithful UI against mock data. Auth and Mongo Atlas are live (signup persists to `dwindle` cluster). Twelve routes ship in this phase.

| Route | Page |
|---|---|
| `/` | Public landing |
| `/onboarding` | Role selection |
| `/signup`, `/login` | Auth |
| `/home` | Feed (founder + investor variants) |
| `/explore` | Startups + Professionals directory |
| `/startup/[id]` | Startup detail |
| `/my-startup` | Milestone tracker |
| `/messages` | DMs |
| `/dd-room` | Diligence room |
| `/news` | Curated news |
| `/community` | Topic boards + AMA |

---

## Roadmap

Full phase plan is in [`docs/ROADMAP.md`](./docs/ROADMAP.md). Each phase has its own README under [`docs/phases/`](./docs/phases/) with goals, tasks, acceptance criteria, and dependencies.

| Phase | Title | Status |
|---|---|---|
| 1 | MVP Scaffold (UI shell + auth + mocks) | ✅ Done |
| 2 | [Data Layer — Mongo wiring](./docs/phases/phase-02-data-layer.md) | 🔜 |
| 3 | [Realtime & Notifications](./docs/phases/phase-03-realtime.md) | ✅ Done |
| 4 | [Verification & Trust](./docs/phases/phase-04-verification.md) | 🔜 |
| 5 | [Due Diligence Room](./docs/phases/phase-05-dd-room.md) | 🔜 |
| 6 | [Professional Marketplace](./docs/phases/phase-06-marketplace.md) | 🔜 |
| 7 | [Payments & Subscriptions](./docs/phases/phase-07-payments.md) | 🔜 |
| 8 | [News & Editorial](./docs/phases/phase-08-news-content.md) | 🔜 |
| 9 | [Community & Moderation](./docs/phases/phase-09-community.md) | 🔜 |
| 10 | [Search & Personalization](./docs/phases/phase-10-search.md) | 🔜 |
| 11 | [Mobile Apps](./docs/phases/phase-11-mobile.md) | 🔜 |
| 12 | [Security, Privacy & Compliance](./docs/phases/phase-12-security-compliance.md) | 🔜 |
| 13 | [DevOps & Deployment](./docs/phases/phase-13-devops-deployment.md) | 🔜 |
| 14 | [Analytics & Growth](./docs/phases/phase-14-analytics.md) | 🔜 |

---

## Stack

- **Framework**: Next.js 16 (App Router, Turbopack, React Compiler) + TypeScript
- **UI**: Tailwind CSS v4 + custom design system (`src/components/ui/*`)
- **Database**: MongoDB Atlas + Mongoose
- **Auth**: NextAuth v5 (credentials provider)
- **Fonts**: Inter, JetBrains Mono, Space Grotesk

## Run

```bash
npm install
npm run dev   # http://localhost:3000
```

`.env.local` requires:
```
MONGODB_URI=...
NEXTAUTH_SECRET=...
NEXTAUTH_URL=http://localhost:3000
```

### Optional: Realtime, email, web push (Phase 3)

All three integrations have graceful fallbacks — without keys, the app still
runs, but realtime/email/push are no-ops.

```
# Pusher Channels — realtime transport
PUSHER_APP_ID=...
PUSHER_KEY=...
PUSHER_SECRET=...
PUSHER_CLUSTER=ap2
NEXT_PUBLIC_PUSHER_KEY=...       # same as PUSHER_KEY
NEXT_PUBLIC_PUSHER_CLUSTER=ap2   # same as PUSHER_CLUSTER

# Resend — transactional email
RESEND_API_KEY=...
RESEND_FROM="Dwindle <no-reply@yourdomain.com>"

# Web push (VAPID). Generate with: npx web-push generate-vapid-keys
VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:no-reply@yourdomain.com
NEXT_PUBLIC_VAPID_PUBLIC_KEY=...  # same as VAPID_PUBLIC_KEY
```

### Node version note
The dev/build/start scripts preload [`scripts/polyfill.js`](./scripts/polyfill.js) to shim `process.getBuiltinModule` for Node 21. On Node 22+ the polyfill is a no-op — the shim can be removed from `package.json`.

---

## Conventions

- Mocks live in `src/lib/mock/*` and are swapped page-by-page in Phase 2.
- Models live in `src/models/*` and are the source of truth for shape.
- Server Components read from Mongo; mutations go through Server Actions in `src/server/actions/*` (to be added in Phase 2).
- UI primitives are in `src/components/ui/*`. Compose, don't replicate.
