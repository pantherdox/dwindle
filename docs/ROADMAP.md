# Dwindle Roadmap

A 13-phase path from the current Phase 1 scaffold to a production-ready, monetized, multi-platform startup ecosystem network.

Phases are loosely ordered by dependency. Many can run in parallel once Phase 2 (real data) lands. **Effort estimates assume one mid-senior full-stack engineer.** Adjust for team size.

| # | Phase | Why it matters | Effort | Depends on |
|---|---|---|---|---|
| 1 | MVP Scaffold | Establish design + shape + auth | — | — |
| 2 | [Data Layer](./phases/phase-02-data-layer.md) | Make every screen real | 2 wk | 1 |
| 3 | [Realtime & Notifications](./phases/phase-03-realtime.md) | Make the network feel alive | 1.5 wk | 2 |
| 4 | [Verification & Trust](./phases/phase-04-verification.md) | Without trust, deal flow dies | 2 wk | 2 |
| 5 | [Due Diligence Room](./phases/phase-05-dd-room.md) | The investor-side moat | 2.5 wk | 2, 4 |
| 6 | [Professional Marketplace](./phases/phase-06-marketplace.md) | Monetizable lawyer/CA layer | 2 wk | 2, 4 |
| 7 | [Payments & Subscriptions](./phases/phase-07-payments.md) | Revenue | 2 wk | 6 |
| 8 | [News & Editorial](./phases/phase-08-news-content.md) | Solve cold-start engagement | 1.5 wk | 2 |
| 9 | [Community & Moderation](./phases/phase-09-community.md) | Sticky daily use | 2 wk | 2, 3 |
| 10 | [Search & Personalization](./phases/phase-10-search.md) | Discovery at scale | 2 wk | 2 |
| 11 | [Mobile Apps](./phases/phase-11-mobile.md) | Reach + retention | 4 wk | 2, 3, 7 |
| 12 | [Security, Privacy & Compliance](./phases/phase-12-security-compliance.md) | Required to sell to firms | 2.5 wk | All above |
| 13 | [DevOps & Deployment](./phases/phase-13-devops-deployment.md) | Ship safely | 1.5 wk | 12 |
| 14 | [Analytics & Growth](./phases/phase-14-analytics.md) | Learn what moves KPIs | 1 wk | 13 |

---

## Critical path to public beta (V1)

The minimum spine for a paid public launch:

```
Phase 2 → Phase 4 → Phase 5 → Phase 6 → Phase 7 → Phase 12 → Phase 13
```

Roughly **12 weeks** for one engineer; **6–7 weeks** with a two-engineer split (one frontend-leaning, one backend/infra-leaning).

## Parallelizable side tracks

Once Phase 2 lands, these are safe to run in parallel:
- Phase 3 (Realtime) and Phase 8 (News) — both are additive
- Phase 10 (Search) — once data shapes are stable
- Phase 9 (Community) — depends on Phase 3 for live AMA features

## What's deliberately not in scope (yet)

These are documented as deferred in each phase's "Out of scope" section:
- Acting as a regulated broker-dealer (PRD §5.3 disclaimer)
- AI-generated content tools for posts/decks
- Multi-language i18n (English-only at launch)
- Web3/token features
- White-label / multi-tenant ecosystems for accelerators

These can become Phase 15+ once the core is stable.

---

## How to read each phase doc

Every phase README has the same six sections:

1. **Goal** — one-line outcome
2. **Why** — the user/business problem it solves (so future-you can re-prioritize)
3. **Tasks** — checkable, ordered work items
4. **Acceptance criteria** — what "done" looks like
5. **Dependencies** — prior phases + external services
6. **Out of scope** — what NOT to build here, so the phase stays bounded

When you start a phase, copy its task list into your tracker (Linear/GitHub Projects) and treat the doc as the contract.
