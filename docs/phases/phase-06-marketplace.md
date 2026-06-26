# Phase 6 — Professional Marketplace

> Lawyers and CAs publish packaged services, founders book and pay through Dwindle.

## Goal
A lawyer publishes "Startup Incorporation — ₹15,000" with available time slots; a founder books it, pays in escrow, and the professional gets paid on completion minus Dwindle's platform fee.

## Why
This is the second monetization engine after subscriptions (Phase 7). PRD §6.2 specifies an 8–12% platform fee on completed engagements. Lawyers and CAs already exist in the network from Phase 4 verification — this phase gives them a way to earn.

## Tasks

### 6.1 Service packages
- [ ] CRUD UI for professionals at `/services/manage`
- [ ] Service fields (already in `Service` model): title, description, price, currency, duration, deliverables
- [ ] Pricing model: fixed-price, hourly, retainer
- [ ] Draft / Published toggle

### 6.2 Availability calendar
- [ ] Professional sets weekly availability (e.g. Mon-Fri 10-18 IST)
- [ ] Time-off / blocked dates
- [ ] Sync with Google Calendar (optional, OAuth)
- [ ] Public view shows the next 14 days of bookable slots

### 6.3 Booking flow
- [ ] Founder picks service + slot → checkout (Phase 7 wires Stripe)
- [ ] Funds held in escrow (Stripe Connect destination charges)
- [ ] Professional accepts within 48h or booking auto-cancels with full refund
- [ ] State machine: `requested → accepted → in-progress → delivered → completed | disputed`

### 6.4 Proposal system
- [ ] Founder posts a brief: "Need a Series A term sheet review"
- [ ] Eligible professionals can submit proposals (scope + price + timeline)
- [ ] Founder picks one, which converts to a booking
- [ ] Proposal expires after 7 days

### 6.5 Reviews & ratings
- [ ] After `completed`, both sides rate each other (1–5 + free text)
- [ ] Public reviews on professional profile, aggregate rating shown in search
- [ ] Cannot be deleted; can be appealed to admin
- [ ] Surface "X bookings, 4.9 avg" badges in cards (the UI already shows ★ 4.9)

### 6.6 Messaging integration
- [ ] Every booking auto-creates a group conversation: founder + professional + (optionally) Dwindle support
- [ ] Files exchanged during the booking are scoped to that conversation, not public

### 6.7 Dispute resolution
- [ ] Either party can mark `disputed` with reason + evidence
- [ ] Funds held until admin resolves
- [ ] Admin tool at `/admin/disputes` with full audit trail
- [ ] Resolution outcomes: full refund / partial refund / release to professional

### 6.8 Tax & invoicing
- [ ] Auto-generate GST-compliant invoices (India) on `completed`
- [ ] Professional supplies GSTIN once; reused across invoices
- [ ] Downloadable PDF + emailed to both parties

## Acceptance criteria
- [ ] A booking lifecycle from request to payout takes <5 clicks per actor
- [ ] Escrow funds never sit on Dwindle's balance — Stripe Connect direct-to-professional
- [ ] Cancellation policy is enforced server-side (the founder cannot keep the money if the professional already delivered)
- [ ] Average rating on a profile updates within 2 seconds of a new review

## Dependencies
- Phase 2 (`Service`, `Booking` models live)
- Phase 4 (only verified professionals can publish)
- Phase 7 lands the actual payments + escrow

## Out of scope
- Sub-contracting (professional A bringing in professional B)
- Multi-currency settlement beyond INR + USD
- Long-running retainer subscriptions (handled by Phase 7 subscriptions)
