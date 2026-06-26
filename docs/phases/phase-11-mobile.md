# Phase 11 — Mobile Apps

> Native iOS + Android via React Native + Expo, sharing core data hooks with web.

## Goal
A Dwindle app on the App Store and Play Store with parity on the core flows: feed, post, DM, listing detail, express interest, view DD docs (read-only), bookings. Push notifications for everything from Phase 3.

## Why
The PRD targets mobile as Phase 2. Investors triage deal flow from their phone. Founders post milestone updates on the go. DMs without mobile push lose to WhatsApp. Without native apps, daily-active retention is capped.

## Tasks

### 11.1 Project setup
- [ ] **Expo SDK 53+** with TypeScript
- [ ] Monorepo migration: move web to `apps/web`, mobile to `apps/mobile`, shared code to `packages/core`
- [ ] **Turborepo** or pnpm workspaces for the monorepo
- [ ] Share: Mongoose model types, Zod schemas, Server Action contracts, design tokens

### 11.2 Design system port
- [ ] Mirror tokens from web `globals.css` into a React Native theme module
- [ ] Build native equivalents of: Button, Card, Badge, Avatar, Input (with `react-native-svg` for icons)
- [ ] Use **NativeWind** (Tailwind for RN) to keep the same class-based styling discipline

### 11.3 Navigation
- [ ] **Expo Router** with the same `/home`, `/explore`, `/messages` paths as web
- [ ] Bottom tab bar: Home, Explore, Messages, DD, More
- [ ] Stack navigators inside each tab

### 11.4 Core screens (parity)
- [ ] Auth + onboarding (with native role picker)
- [ ] Home feed (founder + investor variants)
- [ ] Explore — startups + professionals tabs
- [ ] Startup detail with Express Interest
- [ ] My Startup milestones (read + add proof from camera roll)
- [ ] Messages with attachments + typing indicator
- [ ] DD Room **read-only** (uploads stay on web initially)
- [ ] News + Community threads
- [ ] Settings + billing

### 11.5 Native-only features
- [ ] **Push notifications** via Expo Push for everything Phase 3 sends
- [ ] **Biometric auth** (Face ID / Touch ID) for app unlock
- [ ] **Document scanner** for milestone proof / KYC (Expo Camera + ML Kit text recognition)
- [ ] **Haptic feedback** on key actions (Interested tap, milestone marked done)
- [ ] **Deep links** so notification taps open the right screen

### 11.6 Offline + sync
- [ ] Cache last 50 feed posts + open conversations via MMKV
- [ ] Send-queue for messages composed while offline
- [ ] Optimistic UI for reactions + comments

### 11.7 App Store + Play Store
- [ ] Apple Developer account + Play Console enrollment
- [ ] App icons, splash, screenshots (use Phase 1 designs as base)
- [ ] Privacy nutrition labels matching `/privacy` policy
- [ ] In-App Purchase wiring for subscription tiers (Apple takes 15-30%, factor into pricing)
- [ ] TestFlight + Play Internal Testing rounds before public release

### 11.8 CI/CD for mobile
- [ ] **EAS Build** for binaries
- [ ] **EAS Submit** for store uploads
- [ ] Channel-based OTA updates for hotfixes (no store review for JS-only changes)

## Acceptance criteria
- [ ] App passes Apple + Google review on first submission
- [ ] Cold-start to feed render in <2.5s on iPhone 12 / Pixel 6
- [ ] Push notification tap deep-links to the correct screen with auth restored
- [ ] DD Room PDF viewer renders 100-page deck smoothly with pinch-zoom

## Dependencies
- Phase 2 (stable Server Actions to call)
- Phase 3 (notifications infra — Expo Push integrates here)
- Phase 7 (IAP-compatible subscription product configuration)
- Phase 12 (privacy policy required for store submission)

## Out of scope
- Tablet-optimized layouts (iPad/Android tablets) — best-effort scaling for V1
- iOS widget extensions / Live Activities
- Android Wear / Apple Watch companions
- Full DD Room write access on mobile (upload via web for V1)
