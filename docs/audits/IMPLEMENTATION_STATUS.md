# Averon — Implementation Status (post-audit, auth deferred)

Companion to `PRODUCTION_READINESS_AUDIT.md`. The audit (2026-12-31) found a
frontend-only demo with no backend. Per owner decision, **everything except
P0-1 (real authentication) was implemented** in the working tree on
2026-12-31. This file records what is done, how it was verified, and what
remains blocked on operator/credential steps.

## Deploy order (important)

1. Apply the schema to the hosted Supabase project (operator login required —
   the project currently still runs the *legacy blueprint* tables, verified
   live: all 19 ecosystem tables exist and are empty; `todos` exists):
   ```bash
   npx supabase login && npx supabase link --project-ref <ref>
   npx supabase db push
   ```
   The first migration reconciles the legacy blueprint automatically **only
   if legacy tables are empty**; otherwise it aborts with instructions.
   The second migration drops the stray `public.todos` test table.
2. Set server-only `SUPABASE_SECRET_KEY` in Vercel (Production + Preview).
3. Deploy the app. Until step 1, `/api/state` and `/api/ops` answer
   `503 schema_missing` and the client honestly stays in local demo mode
   (seed cache + queued outbox) — verified by smoke test 2026-12-31.

## What was implemented

| Task | Status | Evidence |
|---|---|---|
| **P0-1 Auth** | **DEFERRED by owner decision** | Actor picker remains (shell member select). Server re-derives role from DB memberships on every op; `app_members.auth_user_id` + `authenticated` RLS policies are ready for the future session swap. OTP/SSO onboarding copy now states auth is deferred; demo OTP requires the shown demo code. |
| **P0-2 Schema as migrations** | DONE | `supabase/migrations/20261231120000_averon_production_schema.sql` (orgs, memberships incl. multi-org, events lifecycle, bars, products, orders/items, append-only payments, stock movements/adjustments, cash sessions/movements with unique-open index, closures, tasks/issues/comms/spaces, notifications, audit) + legacy reconciliation guard + RLS (org-scoped audit/notifications fixed, deny-all tables fixed, assignee column-guard trigger). Old blueprints and `todos` migration deleted. |
| **P0-3 Commerce RPCs** | DONE | `create_order` (DB re-pricing, atomic conditional stock decrement, discount policy, sequences for TX/#AV, client_op_id idempotency, multi-bar rejection), `confirm_payment`/`fail_payment` (Orange Money pending→confirmed with reference), refund request/authorize as reversing ledger entry + stock restore, `cancel_order`, `ticket_pickup` (staff allowed), `prep_transition` (state machine + bartender claim + bar assignment), cash open/movement (dual-control cash-out)/close (theoretical derived from ledger), stock report/review (delta against current stock, owner-gated approvals, rupture flag), event activate/propose/confirm closure with checklist + snapshot. UI: cart split per bar (`lib/checkout.ts`), OM reference required, Card removed everywhere, cashier catalog read-only. |
| **P0-4 Realtime + offline outbox** | DONE (polling-based) | Client store rewritten: server snapshot (`GET /api/state`) is truth; mutations dispatch idempotent ops to `POST /api/ops` (server dedups via `client_operations`); IndexedDB holds snapshot cache + outbox (`lib/offline-sync.ts` v2); header **Simulate Offline** toggle is real; BroadcastChannel remains same-browser only. Cross-device updates arrive via snapshot refresh (after own ops, on reconnect/focus, 20s poll) — Supabase Realtime publication is enabled in SQL for a future websocket push upgrade. |
| **P1-1 Audit trail** | DONE | RPCs write audit rows for order/payment/refund/cash/stock/prep/closure; service ops audit team/task/issue/space changes; Owner Reports tab now renders the audit table. `resetDemoData` disabled in server mode (button hidden, store rejects). |
| **P1-2 Event lifecycle** | DONE | Draft→Active→Closure Proposed→Closed enforced in RPCs; confirm requires proposed state, owner role, no open orders/sessions; Closed blocks `create_order`; snapshot stored in `event_closures`. Owner UI buttons per state. |
| **P1-3 Identity-correct workspaces** | DONE (within deferred auth) | Shell actor = specific member (not first-of-role); cashier session/order identity follows actor; bartender queue/stock scoped to assigned bar; staff `#AV-` pickup section + order notifications surfaced. |
| **P1-4 Reporting** | DONE | Dashboard double-count removed (hourly series derived from real orders server-side); ledger event-scoped; CSV export complete (items/discount/OM ref/refund authorizer/session) with proper quoting. |
| **P1-5 Headers/validation/deps** | DONE | CSP/HSTS/XFO/nosniff/Referrer/Permissions headers in `next.config.ts`; lint no longer ignored at build; server-side validators (`lib/server/http.ts`) on all ops; removed `@google/genai`, `firebase-tools`, `@hookform/resolvers`, `class-variance-authority`, `tw-animate-css`, `@tailwindcss/typography` (582 packages); `postcss`/`tar` overrides; aligned `eslint-config-next` intent (16.x kept — 15.x breaks with ESLint 9.39 via rushstack patch, noted residual). **`npm audit`: 0 vulnerabilities.** |
| **P1-6 CI** | DONE | `.github/workflows/ci.yml`: app job (tsc, lint, guardrails, unit tests, audit gate `--omit=dev --audit-level=high`, build) + database job (PostgreSQL binaries + `scripts/test-db.mjs`). |
| **P2-1 Tests** | DONE (core) | DB assertions: 11 scenarios on real PostgreSQL 19 (`scripts/test-db.mjs` + `scripts/test-db-assertions.sql`) — repricing, idempotent replay, atomic oversell rejection, multi-bar rejection, OM confirm idempotency, prep state machine/claim, refund restore + reversing entry, cash dual-control + derived variance, stock delta/owner-gate/rupture, closure guards, RLS cross-tenant. Unit tests: 9 Node-runner tests (`scripts/unit/`) for checkout split, validators, RBAC. Two-device Playwright e2e not added (no browser harness in repo); game-day remains manual (below). |
| **P2-2 Field usability** | PARTIAL | Bartender scoped to assigned bar; staff pickup with `#AV-` search; large touch targets unchanged. Real-device bartender trial still required. |
| **P2-3 Uploads** | DONE (validated seam) | `POST /api/uploads` verifies member + mime allowlist + decoded size (2MB default) before returning the data URL stored via entity ops; catalog/avatar uploads route through it with local-demo fallback. Server-side storage buckets remain future work. |
| **P2-4 Observability/DR** | PARTIAL | Structured server error logs (`[api/ops]` etc., visible in Vercel logs); no external error tracker wired. Backup/restore is a Supabase project setting — operator checklist in audit §I. |
| **P3** | Schema-ready | Multi-org memberships + org switcher in shell; OM callback endpoint (`POST /api/payments/om/callback`) implements the provider seam (signature verification TODO with real credentials); inventory batches/transfers remain future (stock movements ledger now exists to build on). |

## Verification executed (2026-12-31, this machine)

| Check | Result |
|---|---|
| `npx tsc --noEmit` | ✅ 0 |
| `npm run lint` | ✅ 0 |
| `npm run build` | ✅ 0 (lint now runs inside build) |
| `npm run test:unit` | ✅ 9/9 |
| `npm run test:db` | ✅ 11/11 assertions on scratch PostgreSQL 19 (incl. legacy-reconciliation stub) |
| `npm run test:shell` / `test:i18n` | ✅ / ✅ |
| `npm audit` | ✅ **0 vulnerabilities** (was 12) |
| Prod smoke (`next start`) | ✅ security headers present; `/api/health` ok; `/api/state` + `/api/ops` → 503 `schema_missing` pre-migration (by design) |
| Live Supabase read probes | Legacy blueprint tables confirmed present+empty via anon; `todos` row present; no writes performed |

## Known residuals / next steps

1. **Operator:** `supabase db push` + set `SUPABASE_SECRET_KEY` in Vercel, then deploy (order matters — see top).
2. **P0-1 Auth (deferred):** swap body actorId for verified Supabase session in `app/api/ops` + `app/api/state`; link `app_members.auth_user_id`; enforce the already-written `authenticated` RLS policies in direct client queries if ever introduced.
3. **Realtime push:** enable Supabase Realtime subscriptions in the client (publication already includes commerce tables) to replace 20s polling.
4. **Orange Money:** add callback signature verification + provider credentials; until then cashier-confirmed references are the operational path.
5. **Game-day:** two-phone rehearsal (cashier + bartender, Wi-Fi killed mid-service) before first real event — not automatable here.
6. `eslint-config-next` stays at 16.x with Next 15 (15.x config crashes on ESLint 9.39); revisit on Next 16 upgrade. Next 16 would also clear the (now overridden) nested-PostCSS advisory cleanly.
7. The untracked audit brief `components/text 1` was left untouched (it is the task input, not app code).
