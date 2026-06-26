# Phase 7 — Payments & Subscriptions

> Stripe (global) + Razorpay (India), four plan tiers, marketplace escrow, and platform fees.

## Goal
A user picks Founder Pro, gets charged in their local currency, and unlocks the gated features the same instant. A founder books a CA, money is held in escrow, released on delivery, with Dwindle's fee deducted automatically.

## Why
The PRD lists subscriptions, platform fees, and promoted listings as the three revenue lines. Without this phase, Dwindle is a free app with no path to break-even.

## Tasks

### 7.1 Payment provider strategy
- [ ] **Stripe** for global card payments + Connect for marketplace
- [ ] **Razorpay** for India UPI/cards + Route for marketplace
- [ ] User's billing country (set at signup) routes them to the right provider
- [ ] Single internal `PaymentIntent` abstraction so the rest of the app doesn't care which provider is used

### 7.2 Subscription tiers
Match PRD §6.1:

| Plan | Price | Gated features |
|---|---|---|
| Free | $0 | Basic profile, feed, 1 startup listing |
| Founder Pro | $29/mo | Unlimited listings, DD Room, analytics |
| Investor Pro | $49/mo | Advanced filters, deal alerts, co-investor view |
| Consultant Pro | $39/mo | Featured profile, unlimited proposals, calendar sync |
| Enterprise | Custom | Team seats, API access, SSO, white-glove onboarding |

- [ ] Create Stripe Products + Prices, Razorpay Plans
- [ ] `Subscription { user, provider, planId, status, currentPeriodEnd, cancelAtPeriodEnd }` collection
- [ ] Webhook handlers at `/api/webhooks/stripe` and `/api/webhooks/razorpay`
- [ ] Idempotency: store webhook event IDs to prevent double-processing

### 7.3 Feature gating
- [ ] Add `requirePlan(userId, planTier)` helper used by Server Actions
- [ ] Soft paywall UI components: `<PaywallCTA feature="dd-room" />`
- [ ] Track "gate hit" events for funnel analysis (Phase 14)

### 7.4 Marketplace escrow (Stripe Connect)
- [ ] Professionals onboard to Stripe Express (or Razorpay Route)
- [ ] On booking checkout: charge total to founder, hold in platform balance
- [ ] On `delivered → completed`: transfer `(total - platformFee)` to professional
- [ ] Platform fee: configurable per professional tier; default 10%

### 7.5 Promoted listings & ads
- [ ] Startups can boost a listing for X days for $Y — `Promotion { startup, startsAt, endsAt, amountPaid }`
- [ ] Promoted listings get a subtle "Sponsored" badge + higher rank in Explore
- [ ] Ad budget cap per startup per month

### 7.6 Billing UI
- [ ] `/settings/billing` page: current plan, next invoice, change plan, cancel, payment method
- [ ] Stripe Customer Portal / Razorpay equivalent for self-service
- [ ] Invoices list with download (PDF)

### 7.7 Free trial + coupons
- [ ] 14-day free trial on all Pro plans
- [ ] Promo code support (PRD §12 mitigation: "Offer free Consultant Pro for first 6 months")
- [ ] Single-use referral codes

### 7.8 Tax + compliance
- [ ] Stripe Tax for global VAT/sales tax
- [ ] GST handling for India (separate line item)
- [ ] Auto-emailed invoices on every charge

### 7.9 Failed payment dunning
- [ ] 3-attempt retry (Stripe Smart Retries / manual scheduler for Razorpay)
- [ ] Email + in-app banner during grace period
- [ ] Auto-downgrade to Free on final failure

## Acceptance criteria
- [ ] Subscribing immediately enables the gated feature on every page within the same session
- [ ] Cancelling at period end keeps access until period end, then auto-downgrades
- [ ] A booking refund returns funds to the founder without admin intervention
- [ ] All payment state survives a webhook delivered twice (idempotency works)
- [ ] No card data ever touches our servers (PCI scope = SAQ A)

## Dependencies
- Phase 2 (User model + Server Actions)
- Phase 6 (booking lifecycle states the escrow attaches to)
- Stripe account in restricted/live mode
- Razorpay merchant account with KYC complete

## Out of scope
- Crypto / stablecoin payments
- Actually facilitating investment transactions on-platform (PRD §5.3 disclaimer)
- Marketplace settlement in currencies beyond INR + USD
