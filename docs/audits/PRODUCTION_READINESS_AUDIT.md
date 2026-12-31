# Averon — Comprehensive Production Readiness Audit

| Field | Value |
|---|---|
| Date | 2026-12-31 |
| Scope | **Audit only.** No application code was modified, no migration was created or applied, no package was installed or removed, no destructive operation was run. The only file created by this audit is this report. |
| Local repository audited | `C:\Users\a\Documents\Neda\project\Averon\averon` |
| Git HEAD (at audit start) | `fafd75d feat: product photos in bartender queue, inventory and history`, branch `main`, tracking `origin/main`. Working tree clean except the untracked audit brief itself (`components/text 1`). |
| Git remote (actual) | `https://github.com/neweradigitaleagency-tech/Averon-.git` — **note:** the brief cites `neweradigitalagency-tech/Averon-`; the configured remote and the Vercel account use the spelling `neweradigitaleagency-tech`. Verify which GitHub org is canonical before relying on either. |
| Live systems checked (read-only) | Vercel project `averon-` (production `https://averon-rho-six.vercel.app`), Supabase project's public Auth settings + anon REST probes. See Appendix 2. |
| Tracked files | 89 (`git ls-files`): `components/` 27, `public/` 17, `lib/` 11, `app/` 6, `src/` 6, `supabase/` 5, `hooks/` 2, `scripts/` 2, assorted root config. |

**How to read statuses.** `COMPLETE` = implemented end-to-end (UI + persistence + server enforcement). `PARTIAL` = works in a limited/local form. `FRONTEND ONLY` = UI/state exists, no backend persistence or enforcement. `MOCKED` = simulated behaviour presented as real. `MISSING` = not implemented. `UNVERIFIED` = could not be confirmed with the access available; the exact verification required is stated.

> **Central finding, stated once here because every section depends on it:** the running application has **no backend**. Supabase Auth is never called, the Supabase clients in `lib/supabase/` are never imported, and there is not a single `supabase.from(...)` call in the codebase. Every workflow executes in one browser: UI → React context store (`lib/averon-store.tsx`, ~3,100 lines) → whole-state JSON blob in IndexedDB + localStorage → tabs of the *same browser* via `BroadcastChannel`. The production-shaped SQL schema exists only as two unreconciled blueprint files outside `supabase/migrations/`, and the only migration that is actually applied to the live Supabase project is a test `todos` table. Averon today is a single-device interactive demo — a good one — not a system that can run a real multi-device event.

---

## A. Executive Summary

**Current technical maturity.** The presentation layer is mature: a complete 5-role PWA shell (Owner, Event Manager, Cashier, Bartender, Staff) with role workspaces, EN/FR i18n, dark/light themes, PWA install, offline-capable local persistence, and same-browser multi-tab sync. The backend layer does not exist yet: no authentication, no server-side authorization, no database writes, no cross-device realtime, no server-side financial/inventory invariants. Code quality gates that do exist pass: `tsc --noEmit` ✅, `eslint` ✅, `next build` ✅, both Python guardrail scripts ✅ (full results in Appendix 1).

**Overall deployment readiness: NO-GO for real event operations.** The app *is* deployed (Vercel production responds, builds succeed) and is safe to show as a demo. It is **not** safe to handle real orders, money, or stock for these reasons:

**Critical blockers (P0)**

1. **No authentication or authorization enforcement.** Role is a `<select>` dropdown (`components/layout/AveronShell.tsx:670-683`); anyone can become Owner in one click. OTP onboarding accepts any 6 digits; SSO and invites are local toasts. There is no session, no middleware, no protected route.
2. **No server persistence.** All orders/payments/stock/cash data live in a per-browser IndexedDB/localStorage blob seeded from `lib/seed-data.ts`. Two devices (cashier + bartender) are two independent, divergent universes. "Sync" flips local flags after pinging `/api/health`; no payload is ever sent anywhere.
3. **Financial integrity is client-side arithmetic on user-editable data.** Totals are computed twice from caller-supplied prices, payments are simulated (Orange Money has no provider call), refunds overwrite payment status in place with a free-text authorizer name, there are no idempotency keys (double-submit and same-millisecond timestamp ids can mint duplicate orders/tickets), and **no financial operation writes an audit record**. Any role can wipe the entire ledger locally via unguarded `resetDemoData`.
4. **Inventory can oversell by construction.** Stock deduction is `Math.max(0, stock - qty)` in the browser: the sale is recorded in full even when stock is insufficient, restoration on refund/cancel does not exist, and there is no atomic decrement, reservation, or version check. The "two cashiers, last unit" scenario fails on every axis (same tab: both sales succeed; cross-tab: one sale is lost; cross-device: unbounded oversell).
5. **The Supabase schema that would fix this is not applied and is not deployable as-is.** `averon_ecosystem_rls.sql` and `staff_rls.sql` sit outside `migrations/` (so `supabase db push` ignores them), they conflict with each other, six tables have RLS enabled with zero policies (deny-all, which also silently breaks the policies that subquery them), there is no org-membership table (multi-org per user is impossible in the schema: `user_profiles.organization_id` is a single FK), and **there are no tables at all for bars, products, inventory, orders, payments, refunds, cash sessions, or preparation tickets** — the entire commerce core.

**Main architectural risks** (detail in §B, §H): single-blob whole-state persistence with last-writer-wins cross-tab replacement; a ~3,100-line context monolith (~60 actions) as the only "service layer"; seed data as the de-facto production dataset on every fresh device; lint ignored during builds despite passing locally; AI Studio / Firebase / Gemini remnants and unused dependencies (`@google/genai`, `firebase-tools`) widening supply-chain surface (`npm audit`: 2 high, 10 moderate — §D).

---

## B. Existing Architecture

### B.1 Actual technology stack (traced, not README-copied)

| Layer | Reality |
|---|---|
| Framework | Next.js 15 App Router (`next` ^15.4.9; built with 15.5.31), React 19.2, TypeScript ^5.9.3 (`strict: true`, `tsconfig.json:7`), target ES2017 |
| Styling | Tailwind CSS v4 (`@tailwindcss/postcss` 4.1.11, CSS-first config in `app/globals.css`, `@custom-variant dark`), `motion` 12, `lucide-react`, `clsx` + `tailwind-merge` |
| App routes | One page (`app/page.tsx` → `<AveronApp/>`), one API route (`app/api/health/route.ts`, unauthenticated `{ok, ts}`), `app/manifest.ts`, `app/icon.png`. **No nested routes, no server actions, no middleware.** All navigation is in-state tabs (`components/AveronApp.tsx` router). |
| Client/server boundary | 28 files carry `'use client'` — effectively the whole UI plus the store. Only `app/layout.tsx`, `app/page.tsx`, `app/manifest.ts`, `app/api/health/route.ts` are server components. The app is functionally an SPA served from a Next shell. |
| State | Single React Context provider (`AveronProvider`, `lib/averon-store.tsx:245`) holding one `useState<AveronState>` (`:246`), mutated through `commitState(updater, syncMeta)` (`:432-475`). No reducer library, no query/server-state layer, no per-entity stores. |
| Persistence (runtime) | IndexedDB `averon_offline_db` / store `workspace` / key `averon_state_v1` **and** localStorage `averon_state_fallback_v1`, each holding the *entire* `AveronState` JSON blob (`lib/offline-sync.ts:3-7,61-85`). Writes are fire-and-forget; quota/IDB failures are swallowed. |
| Cross-tab sync | `BroadcastChannel('averon_realtime_sync_v1')` posting the full state on every online commit; receivers replace state unconditionally (`lib/averon-store.tsx:380-388`) — no version, merge, or conflict handling. |
| Backend (intended) | Supabase (`@supabase/ssr` ^0.12.7, `@supabase/supabase-js` ^2.121.0 in `package.json:17-18`; clients in `lib/supabase/client.ts`/`server.ts`). **Dead code: imported nowhere.** Live Vercel env vars for the Supabase URL + publishable key exist in all environments (Appendix 2), and the live project has the test `todos` table (Appendix 2). |
| PWA | `public/sw.js` (precache `/` + icons, bypasses `/_next/` and `/api/`, navigation network-first, other GETs stale-while-revalidate), `app/manifest.ts`, install prompt hook/component. No SW update handling (`skipWaiting()` + `clients.claim()` force takeover). |
| i18n | Custom dictionary (`lib/i18n.ts`), locale persisted per-device (`averon_locale`), pre-hydration bootstrap in `app/layout.tsx`. |
| Tests | Two Python static guardrail scripts (`scripts/verify-averon-shell.py`, `scripts/verify-i18n.py`, wired as `test:shell`/`test:i18n`). No unit tests, no e2e tests, no test runner. |
| Deployment | Vercel project `averon-`, Node 26.x, production at time of audit. `output: 'standalone'` in `next.config.ts:25` (suited to Node/Docker, at best ignored on Vercel). No `vercel.json`, no GitHub Actions. |

### B.2 Data flow as it exists today

```mermaid
flowchart LR
    subgraph Browser1["Device / browser 1 (e.g. Cashier tab)"]
        UI1[Role workspace UI<br/>components/roles/*.tsx]
        STORE1["Context store<br/>lib/averon-store.tsx<br/>single AveronState blob"]
        IDB1[(IndexedDB + localStorage<br/>whole-state JSON)]
        UI1 -->|"useAveron() actions"| STORE1
        STORE1 -->|"commitState → savePersistedState"| IDB1
    end
    subgraph Browser2["Same browser, another tab (e.g. Bartender)"]
        UI2[Role workspace UI]
        STORE2[Context store]
        UI2 --> STORE2
    end
    STORE1 <-->|"BroadcastChannel<br/>full-state replace, last-writer-wins"| STORE2
    STORE1 -.->|"GET /api/health only<br/>'sync' = flip local flags"| API["Next /api/health<br/>{ok, ts}"]
    STORE1 -.->|"never imported / never called"| SUPA["Supabase<br/>lib/supabase/client+server<br/>(dead code)"]
    SEED["lib/seed-data.ts<br/>first-run dataset on EVERY device"] --> STORE1
    Device3["Device 2 / 3 (other phones)"] -.->|"independent blob, independent seed<br/>no communication path"| X["✗ diverged universe"]
```

Consequences that recur throughout this report: identity is "first team member with the selected role" (`getCurrentActor`, `averon-store.tsx:1490-1492`); authorization is `lib/rbac.ts` checks in some store actions and UI tab-hiding in others (most money/stock/closure mutators are unguarded — §F); a fresh browser/incognito starts from seed demo data, and persisted blobs are re-merged with seed defaults on every hydration (`averon-store.tsx:306-375`).

### B.3 Authentication architecture (actual)

None. Grep for `signUp|signIn|signOut|getSession|getUser|onAuthStateChange|resetPasswordForEmail|inviteUserByEmail` over the repo: **0 matches**. No `middleware.*`/`proxy.*` file exists. `app/page.tsx` renders `<AveronApp/>` unconditionally. Onboarding (`components/onboarding/RoleOnboardingFlow.tsx`) accepts any 6-digit OTP (`handleVerifyOtp :204-215`), shows "SSO verified locally — configure OAuth in production" (`:161-172`), and generates invite links to a `/join` route that does not exist. Logout is a duty-status change plus a toast (staff) or a toast only (settings). The live Supabase project's public Auth settings (Appendix 2) show sign-ups enabled with email provider on and all OAuth providers off — a configured-but-unused auth system.

### B.4 Offline architecture (actual)

IndexedDB whole-blob persistence works and survives reload/close. The "sync queue" (`SyncOperation`, `types/averon.ts:519-526`: only `queued|synced`, no payload/attempts/backoff) is appended to only while offline; `syncNow` (`averon-store.tsx:478-527`) pings `/api/health`, waits 450 ms, and marks everything synced. **No operation payload is ever transmitted.** Offline commits are not even broadcast to other tabs (broadcast is gated on being effectively online, `:464-466`). There is no service-worker caching of `/_next/` chunks, so cold offline start reliability is unverified. Full scenario analysis in §H.

### B.5 Database architecture (intended, unapplied)

Two blueprint SQL files plus one applied test migration. Detail and defects in §E. Headline: 19 ecosystem tables (orgs, events, profiles, spaces, tasks, issues, comms, notifications, audit) with RLS mostly written but six deny-all tables, cross-tenant holes, and no commerce tables; a second conflicting `staff_rls.sql` referencing non-existent tables/helpers; `supabase/config.jsonc` is the stock local template (signup on, email confirmation off, min password 6, no SMTP, no storage buckets).

```mermaid
flowchart TD
    MIG["supabase/migrations/<br/>20261230120025_create_todos_test.sql<br/>APPLIED LIVE (verified: anon read 200)"]
    ECO["supabase/averon_ecosystem_rls.sql<br/>19 tables + RLS blueprint<br/>NOT in migrations/ → db push ignores it<br/>UNVERIFIED whether manually applied"]
    STAFF["supabase/staff_rls.sql<br/>conflicting blueprint, references<br/>tables/helpers that do not exist"]
    APP["Running app<br/>IndexedDB/localStorage blob only"]
    MIG -.->|"no connection"| APP
    ECO -.->|"no connection"| APP
    STAFF -.->|"no connection"| APP
```

Whether `averon_ecosystem_rls.sql` was ever applied manually to the live project could not be confirmed with publishable-key-only access (OpenAPI enumeration requires a secret key; see Appendix 2 for the exact verification to run). Either way it is **not connected to the app**, and if applied as-is it would exhibit the deny-all and cross-tenant defects in §E.

---

## C. Feature Implementation Matrix

Status key per brief: COMPLETE / PARTIAL / FRONTEND ONLY / MOCKED / MISSING / UNVERIFIED. "Backend" means a real server/DB path executed by the running app today — which is uniformly absent; rows say so explicitly rather than repeating "none" 40 times.

| Feature | Status | Frontend | Backend | Security | Findings |
|---|---|---|---|---|---|
| App shell, responsive layout, themes, i18n EN/FR | COMPLETE (local) | ✅ `AveronShell`, `lib/i18n.ts` | n/a | n/a | Guardrail scripts pass; nav scroll-to-top on active-link re-click present and tested. |
| PWA manifest + install prompt | COMPLETE | ✅ `app/manifest.ts`, `hooks/usePWAInstall.ts` | n/a | n/a | All referenced icons exist. |
| Service worker offline launch | PARTIAL | ✅ `public/sw.js` | n/a | n/a | `/_next/` bypassed → cold offline start unverified; no update prompt flow. |
| Local persistence (IndexedDB + localStorage) | COMPLETE (local) | ✅ `lib/offline-sync.ts` | Browser only | Data readable/editable by anyone with device access | Whole-state blob; failures swallowed silently. |
| Same-browser cross-tab sync | PARTIAL | ✅ BroadcastChannel | None | n/a | Full-state replace, last-writer-wins, offline commits not broadcast live. |
| Cross-device realtime | MISSING | — | Supabase Realtime never used | — | Bartender on another device never receives orders. |
| Offline queue → server sync | MOCKED | Queue UI exists | `syncNow` only pings `/api/health` + flips flags | No auth on "sync" | False "synced" state; no payload, ack, retry, or idempotency. |
| Registration / login / logout | MOCKED | Onboarding flow UI | No Auth calls anywhere | Any OTP accepted; role = dropdown | No session; logout leaves all data on device. |
| Password recovery | MISSING | — | Not implemented | — | Config template only. |
| User invitations | MOCKED | Local `addTeamMember`; `/join?...` links | No email/token/user creation | Links 404; no expiry | Invited user is an instant local record. |
| Multi-org per user | MISSING | Org is a free-text string | No org entity in app; single-FK in SQL blueprint | — | `AveronState` has no organizations array. |
| Org memberships / event assignments | MOCKED (local) | Team list + space assignments in state | SQL blueprint only, partially deny-all | Frontend role checks only | No per-event membership/role model in code. |
| Event creation / activation | PARTIAL | Owner form → local event, instantly `Active` | None | `createEvent` ungated in store | New events are hollow (no bars/products/schedule); `Closed` locks nothing. |
| Bar management | PARTIAL | Add bar (local); statuses display-only | None (no SQL table) | Ungated | No edit/pause/delete; `Paused`/`High Load` never set by code; capacity ignored in routing. |
| Product catalog & pricing | PARTIAL | Owner add; **Cashier can edit price+stock** | None (no SQL table) | `upsertProduct` unguarded | Cashier catalog edit bypasses stock-approval flow (§F-C). Prices mutable, unversioned. |
| POS order creation | PARTIAL | Cart + checkout UI | None | No store validation; no idempotency | Multi-bar carts route to first item's bar; double-submit duplicates; totals from caller-supplied prices. |
| Cash payment | MOCKED | Tender flow UI | No provider/verification | — | Credits session totals in local state only. |
| Orange Money payment | MOCKED | "Simulate OM timeout" checkbox | No provider call, no txn reference | — | Instant `Completed` unless simulated failure. |
| Card payment | PARTIAL (out of brief scope) | Offered in POS + seed order | Mocked like others | — | Brief scope is cash + Orange Money only; Card presence must be scoped in or out formally (§G). |
| Discounts | PARTIAL | Fixed select + free-text reason | None | No cap/approval; amount not recomputed on cart change | Reason defaults to a canned string. |
| Receipt | PARTIAL | Modal + `window.print()` | n/a | Shown even for `Failed` orders | Snapshot from local order object. |
| Order cancellation | MISSING | — | — | — | No `cancelOrder`; `Cancelled` payment status never assigned. Cart-clear pre-checkout only. |
| Ticket validation / pickup (Cashier) | PARTIAL | Ready list → validate | None | Only guarded cashier action (`cashier:operate`) | No Ready/Completed precondition; any status can be marked picked up. |
| Ticket pickup (Staff `#AV-`) | MISSING | No pickup UI in `StaffWorkspace` | Store explicitly denies staff | — | Ready notifications target staff but are filtered out of the staff view (§F-E). |
| Refunds (request/authorize) | PARTIAL | Manager/Owner buttons | None (no SQL table) | **No store role check on authorize**; free-text authorizer | No stock restore; overwrites status in place; no reason/amount/actor-id/timestamp (§G). |
| Cash register open / cash in-out / close + reconciliation | PARTIAL | Full UI incl. live variance | None (no SQL tables) | First-open-session-of-anyone semantics; approver is typed free text | Identity = first cashier; duplicate open sessions possible via store; variance math duplicated in 4 places. |
| Bartender preparation queue (4-stage) | PARTIAL | Queue UI, timers, history | None (BroadcastChannel same-browser only) | Transitions unguarded; bar filter defaults to all bars | No status preconditions; re-accept overwrites bartender; `ordersHandled` increments per call (§F-D). |
| Duplicate-preparation prevention | MISSING | — | — | — | No claim/version check. |
| Stock visibility / rupture reporting | PARTIAL | Bartender stock tab; rupture zeroes stock | None | Rupture bypasses approval flow | Approval of stale proposal can resurrect stock (§G). |
| Stock adjustments (propose/approve) | PARTIAL | Request flow with `requiresOwner` flag | None | `requiresOwner` enforced in UI only; reviewer ungated | Approval writes stale absolute qty; no timestamps; history in-state only. |
| Inventory ledger / transfers | MISSING | Free-text reason only | No stock-movement entity in app or SQL | — | No per-event/bar/product stock model; catalog global across events. |
| Staff tasks (create/assign/execute/approve) | PARTIAL | Manager + staff UIs; best-guarded flow | SQL blueprint only (broken assignee policies) | Frontend guards exist; SQL blueprint lets assignee set approval | `canApproveTasks` delegation flag never consulted; hard delete exists (guarded). |
| Team communication / announcements / notifications | PARTIAL | Full local UIs | SQL blueprint only | Participant scoping frontend-only | Read flags are global across roles (one role reading hides badge for all). |
| Operational issues / incidents | PARTIAL | Report/manage UIs | SQL blueprint only | `issues:manage` checked in places | Task reports create issues locally. |
| Spaces / venue layout | PARTIAL | Layout editor + assignments | SQL blueprint only | Delegation partially enforced (2 of 4 flags dead) | Frontend delegation shape ≠ SQL per-event flags. |
| Event closure (propose/confirm) | MOCKED enforcement | Propose + confirm buttons | `events.status` check only in blueprint | **Confirm unguarded, bypasses proposal** (`confirmEventClosure` no role/status check) | No closure checklist; trading continues on `Closed` events; no record table. |
| Financial reports / sales ledger | PARTIAL | Owner/manager dashboards, ledger | None | UI-only role separation | Dashboard double-counts seed `hourlySeries` + real orders; ledger not event-scoped (§F-F). |
| Audit logs | FRONTEND ONLY (invisible) | Collected for task/space/issue flows; **rendered nowhere** | SQL blueprint only, cross-tenant | No financial/admin events recorded | `entityType` union excludes order/payment/cash/stock/event/team (§F-F). |
| CSV export | PARTIAL | Owner export (local orders) | n/a | n/a | Omits items/discount/session/refund authorizer; naïve quoting. |
| Seed/demo data | MOCKED as production data | `lib/seed-data.ts` first-run state | n/a | `resetDemoData` callable by any role, wipes ledger | Fresh device = demo universe (incl. fictional ~3.86M FCFA series, a Card order, an already-open cash session). |
| Supabase data layer | MISSING in app | Clients exist (dead code) | Only live table verified: test `todos` | Publishable key correctly public; no secret key in code | §E. |
| CI / automated deployment pipeline | MISSING | — | No GitHub Actions, no `vercel.json` | Builds ignore lint (`ignoreDuringBuilds: true`) | Direct Vercel deploys observed live (Appendix 2). |

---

## D. Security Audit

Severity reflects impact **if Averon were used for a real event today** (the brief's question), not impact as a demo. No secret values are printed anywhere in this section (variable names only).

| # | Severity | Location | Finding | Impact | Correction |
|---|---|---|---|---|---|
| S-01 | **Critical** | `components/layout/AveronShell.tsx:670-683`, `lib/averon-store.tsx:552-557,1490-1492` | Identity is a role dropdown; actor is the first seed member with that role. No Auth calls exist. | Anyone with the URL is Owner: full finance, closure, team control. Complete impersonation. | Supabase Auth sessions; actor = authenticated user everywhere; server-side RBAC (P0-1). |
| S-02 | **Critical** | Store mutators (`createOrder`, refund authorize, cash open/move/close, prep transitions, `reviewStockAdjustment`, closure, team/product admin — `lib/averon-store.tsx` various) | Most privileged actions have **no `hasPermission` check in the store**; protection is UI tab-hiding (`components/AveronApp.tsx:122-163`). | Direct console/context calls bypass every boundary (e.g. cashier-context refund authorization, stock-approval by bartender). | Enforce authorization in the service/API layer for every mutator; deny by default (P0-1). |
| S-03 | **Critical** | `lib/averon-store.tsx:822-877` (`authorizeOrderRefund`), `components/roles/ManagerWorkspace.tsx:509-517` | Refund authorization: no role check in store; manager UI button fires on any Completed order without a refund request; authorizer is a hard-coded display string. | Unauthorized/unrequested refunds; no trustworthy trace of who approved. | Server-side refund workflow: request (actor, reason) → authorize (distinct privileged actor) → reversing ledger entry (P0-3). |
| S-04 | **High** | `supabase/averon_ecosystem_rls.sql` (blueprint) | Cross-tenant reads: `notifications_select_scoped` and `audit_select_mgmt` have **no org scoping** — any authenticated manager can read other orgs' notifications/audit. `profiles_select_org` exposes all org members' email/phone to every member. | Inter-org data leakage the moment the blueprint is applied. | Org-scope every policy via membership join; minimise profile columns per role (P0-2). |
| S-05 | **High** | `supabase/averon_ecosystem_rls.sql` (blueprint) | Privilege escalation: `tasks_update_mgmt_or_assignee_status` has no WITH CHECK/column restriction — an assignee can edit title, assignees, `approval_status`, `approved_by`. `announcements_write_mgmt` grants manager DELETE. UPDATE policies on spaces/connections/issues likewise lack WITH CHECK. | Staff can self-approve tasks; row can be moved across events on update. | Column-level WITH CHECKs / status-only RPCs; revoke delete where not intended (P0-2). |
| S-06 | **High** | `supabase/averon_ecosystem_rls.sql` (blueprint) | Six tables RLS-enabled with zero policies (`organizations`, `events`, `event_task_assignees`, `task_comments`, `issue_comments`, `conversation_members`) → deny-all; subquery-dependent policies (`tasks_select_scoped`, `conversations_select_participant`, `messages_*`) then silently return nothing for staff/participants. No INSERT policy on `user_profiles`, no signup trigger. | Core tenancy unusable; staff task/comms access broken even after "applying the schema". | Complete policy set + profile-creation trigger; test with real users per role (P0-2). |
| S-07 | **High** | `components/roles/CashierCatalogView.tsx:118-198` + `upsertProduct` (`averon-store.tsx:1438-1466`) | Cashiers can create/edit products including **price and stock**, bypassing the bartender→manager/owner adjustment approval flow. | Price tampering and phantom stock by the lowest-trust money-handling role. | Remove cashier catalog write access; server-side permission on product/stock writes (P0-3). |
| S-08 | **Medium** | `next.config.ts` (whole file) | No security headers: no CSP, HSTS, `X-Frame-Options`/frame-ancestors, `Referrer-Policy`, `Permissions-Policy`. `images.remotePatterns` allows any path on `picsum.photos` though all images are local. | Clickjacking/XSS blast-radius, downgrade and embedding exposure; unnecessarily broad image origin. | Add headers via `next.config.ts`/`vercel.json`; remove picsum allowance (P1). |
| S-09 | **Medium** | Whole app (no validation layer) | No zod/`react-hook-form` usage (deps present, unused); store actions accept unvalidated strings/numbers (e.g. negative cash movement amounts accepted by store, negative product stock via `upsertProduct`). File "validation" is client-only `accept=` + size checks in two views; data-URL uploads stored in the state blob. | Corrupt/absurd state reaches the "ledger"; when a backend lands, client checks alone are insufficient. | Server-side schema validation on every mutator; server-side upload validation (type sniffing, size, authZ) (P1). |
| S-10 | **Medium** | `package.json` / lockfile (`npm audit`, Appendix 1) | 1056 dependencies; audit: **2 high** (`postcss <=8.5.22`, `tar <=8.2.0` — transitive/dev-adjacent), **10 moderate**, 0 critical. Unused heavy deps present: `@google/genai` (runtime), `firebase-tools` (dev, very large tree — likely the `tar` exposure path). | Supply-chain risk disproportionate to a POS app; build-time file-read/traversal advisories in PostCSS chain. | Remove unused deps; `npm audit fix` under change control; pin and re-audit in CI (P1). |
| S-11 | **Medium** | `lib/offline-sync.ts`, logout flows | No auth ⇒ no logout semantics: full business blob (prices, orders, cash) remains on the device for the next user; queued "ops" persist across supposed sessions. | Data exposure on shared event devices (the normal case for staff phones). | Real sessions + device lock expectations; clear/encrypt local cache on logout with explicit queued-op handling (P1, with §H design). |
| S-12 | **Low** | `app/layout.tsx:79-83` | Single `dangerouslySetInnerHTML` — static theme/locale bootstrap, no user data. `eval`: none. `console.*` of sensitive data: none found. | No current issue; keep bootstrap static. | No action; re-check if extended. |
| S-13 | **Low** | Env handling | **Positive:** no hardcoded secrets found; `.env.local` is gitignored and untracked (verified); only publishable Supabase values are public; `SUPABASE_SECRET_KEY` appears only as a commented example. Live Vercel envs contain just the two Supabase public vars (Appendix 2). | — | Keep secret key server-only when introduced; add secret-scanning in CI (P2). |
| S-14 | **Low** | `app/api/health/route.ts:5-15` | Sole API route, unauthenticated, accepts no input, returns `{ok, ts}` with `no-store`. | Correct as a health probe; must not grow unauthenticated siblings. | Keep; new routes require auth by default (middleware allowlist). |

**Dependency note.** `npm audit` exit code 1 with the counts above is an environment finding, not a build failure: the production build itself succeeds. Prioritise removing `firebase-tools` + `@google/genai` (unused) before chasing transitive patches.

**RLS recursion risk (unverified).** `profiles_update_self_whitelist` reads `user_profiles` inside its own policy — a known Supabase recursion pattern. Marked UNVERIFIED: needs a live authenticated test (Appendix 2).

---

## E. Database Audit

### E.1 What exists in the repo

| File | Nature | Applied live? |
|---|---|---|
| `supabase/migrations/20261230120025_create_todos_test.sql` | Test scaffold: `public.todos(id, title, created_at)`, anon SELECT grant + `"public can read todos"` policy `USING(true)` | **YES — verified live:** anon REST probe returned `200 [{"id":1}]` (Appendix 2). A stray world-readable test table sits in the production database. |
| `supabase/averon_ecosystem_rls.sql` (643 lines) | Full blueprint: `pgcrypto`, 9 enums (`averon_role`, `duty_status`, …), 19 tables, 5 SECURITY DEFINER helpers, 6 `set_updated_at` triggers, 10 indexes, RLS on all 19 tables, ~25 policies, Realtime publication for 8 tables | **UNVERIFIED** (publishable-key access cannot enumerate the schema; secret key required — Appendix 2). Its own header admits no live instance is attached to the client. If applied, §D S-04…S-06 defects apply. |
| `supabase/staff_rls.sql` (110 lines) | Second blueprint: policies for `staff_tasks`, `task_reports`, `event_announcements`, `announcement_reads`, `audit_logs` via helpers `current_user_role(...)` / `is_assigned_to_event(...)` | **Cannot be applied as-is:** none of those tables/helpers exist; column names (`organization_id` on `audit_logs`, `assigned_to_ids`) contradict the ecosystem schema. Unreconciled duplicate of the same concepts under different names. |
| `supabase/config.jsonc` | Stock local template: `site_url http://127.0.0.1:3000`, signup on, email confirmations off, min password 6, no password requirements, MFA/SMS/OAuth off, SMTP commented out, **all storage buckets commented out (zero buckets)**, auth rate/session limits defaulted/commented | Local-dev template; **not** a production Auth configuration. Live project settings differ (Appendix 2: signup enabled, email on, all OAuth off). |
| `supabase/README.md` | 7-line generic CLI boilerplate | No project information. |

Structural problems independent of content: blueprint files live **outside `supabase/migrations/`**, so the standard `supabase db push` / CI migration flow will never apply them; there is no `seed.sql` (referenced by `config.jsonc:82`, absent), no edge functions, no storage buckets or policies, no views, and three tables (`event_manager_delegations`, `notification_preferences`, plus `audit_logs`-adjacent timestamp columns noted in §E.2) miss the `set_updated_at` trigger pattern used elsewhere. No explicit `GRANT`s in the ecosystem file (relies on platform auto-exposure — UNVERIFIED).

### E.2 Ecosystem blueprint — table-by-table gaps

Tables created: `organizations`, `events`, `user_profiles`, `event_manager_delegations`, `event_spaces`, `event_space_connections`, `event_space_assignments`, `event_tasks`, `event_task_assignees`, `task_comments`, `operational_issues`, `issue_comments`, `team_conversations`, `conversation_members`, `messages`, `announcements`, `notifications`, `notification_preferences`, `audit_logs`.

Key defects (beyond §D): `organizations.owner_user_id` has **no FK** to `auth.users`; `user_profiles.organization_id` is a single nullable FK ⇒ **one org per user**; `user_profiles.email` is not unique; `events` lacks the frontend's `target_revenue`, schedule, zones, contacts, `proposed_by`/`closed_by` fields; `audit_logs` shape differs from the frontend type and has no `organization_id`; `notifications.event_id` is nullable with no org scoping; missing FK indexes on `events.organization_id`, `user_profiles.organization_id/active_event_id`, `audit_logs(event_id, actor_id)`, `announcements.event_id`, `conversation_members.user_id`, `issue_comments.issue_id`. Policies for INSERT on `user_profiles`, `team_conversations`, `notifications`, and all comment tables are absent (app would have no write path even if wired).

### E.3 Entity completeness vs the required 19

| # | Entity | State |
|---|---|---|
| 1 | Organizations | PARTIAL — table only, no policies/grants, unfkeyed owner |
| 2 | User profiles | PARTIAL — table; no INSERT policy/trigger; recursion-risk update policy |
| 3 | Organization memberships | **MISSING** — no join table; single-FK design forbids multi-org |
| 4 | Events | PARTIAL — table with zero policies; missing frontend fields |
| 5 | Event memberships / assignments | PARTIAL — space assignments + single `active_event_id` only; no per-event role table |
| 6 | Bars | **MISSING in SQL** — TS type `BarStation` + local state only |
| 7 | Products | **MISSING in SQL** — TS type + local state only |
| 8 | Inventory | **MISSING in SQL** — single `stock` number on local `Product` |
| 9 | Stock movements | **MISSING everywhere** — free-text reasons; adjustment requests are in-state objects |
| 10 | Orders | **MISSING in SQL** — TS type + local state only |
| 11 | Order items | **MISSING in SQL** — embedded array in local order object |
| 12 | Payments | **MISSING in SQL** — status fields on the local order object; no ledger |
| 13 | Refunds | **MISSING in SQL** — status overwrite + free-text authorizer locally |
| 14 | Cash register sessions | **MISSING in SQL** — local objects; seed ships one pre-opened |
| 15 | Cash movements | **MISSING in SQL** — local objects |
| 16 | Preparation tickets | **MISSING in SQL** — order status fields locally |
| 17 | Staff tasks | PARTIAL — `event_tasks` modelled; comments policy-less; `task_reports` missing |
| 18 | Event closure records | **MISSING** — only a status enum; no record/proposer/confirmer columns |
| 19 | Audit logs | PARTIAL — table + 2 policies, but cross-tenant, shapeless vs frontend, and the app never writes to it |

**Frontend↔DB connection: none.** Zero `supabase.from()` calls; CRUD "works" only against the local blob. Authorization enforced by DB: none (no DB in the loop). Relationships correct: not applicable until the commerce schema exists.

---

## F. Workflow Audit

Execution path for every workflow below: role UI (`components/roles/*.tsx`) → context action in `lib/averon-store.tsx` → `commitState` → whole-blob IndexedDB/localStorage save; BroadcastChannel to same-browser tabs when online. No workflow reaches a server. Identity in every case is fabricated ("first member with role X") unless noted. Per-workflow: implementation · persistence · authorization · failure scenarios · missing · correction. Corrections are consolidated as tasks in §J.

### F-A. Organization & Event Management — org MISSING; events/bars FRONTEND ONLY

- **Implementation:** No `Organization` type exists (org = free-text `organizationName`). `createEvent` (`averon-store.tsx:1468-1488`) instantly activates a hollow event (hard-coded date label, no bars/products/edit/delete/draft). `addBarStation` (`:1417-1436`) binds bars to the active event only. Invites are instant local `addTeamMember` records (`:1364-1387`, `status:'Active'`, no email/acceptance/auth user); removal hard-deletes (`:1404-1415`, no confirm/audit). Delegation flags: only `canManageSpaceAssignments`/`canEditEventSpaces` are ever consulted (`lib/rbac.ts:149-152`); `canManageStaffCategories`/`canApproveTasks` are decorative, and the frontend delegation shape conflicts with the SQL per-event flags.
- **Closure:** `proposeEventClosure` (`:1306-1339`) works locally; `confirmEventClosure` (`:1341-1362`) has **no role or status check** and the Owner UI offers it for any non-closed event, bypassing proposal. `Closed` locks nothing — orders/tasks/cash ignore event status. No reopen, no closure record.
- **Missing:** organizations, memberships, event lifecycle enforcement, bar CRUD, invite lifecycle.

### F-B. Event Manager — PARTIAL (richest local UI; enforcement gaps)

Dashboard/staff/tasks/comms/issues/spaces/orders/stock/incidents/closure-proposal all implemented locally (`ManagerWorkspace.tsx` + sub-views), with guarded task/space/issue actions in the store. Defects: refund-authorize button needs no refund request and no store role check (§D S-03); stock `requiresOwner` is UI-only — `reviewStockAdjustment` (`:1219-1257`) has no role check; notification read is a single global flag, so one role reading clears others' badges; KPI charts reuse fictional seed `hourlySeries`. Manager cannot create events/bars/products in UI (correct intent) but store functions are unguarded.

### F-C. Cashier — PARTIAL; payment MOCKED

- **Open register:** `openCashSession` (`:909-942`) always picks the *first* cashier; no already-open check in store (UI hides the form instead). A second cashier on another terminal operates as the same person.
- **Order:** cart is component state (lost on role switch), capped by render-time stock, spans all bars/events; checkout routes the whole tray to the **first item's bar** (`CashierWorkspace.tsx:174-175`). No in-flight/double-submit guard; no idempotency (§G).
- **Payment:** Cash / Orange Money / **Card** (out of brief scope) all offered. OM completes instantly unless a "simulate timeout" checkbox is ticked; no provider reference, phone, or callback exists. Discount select (0/10%/−2000/−5000) has no cap or approval and is not recomputed when the cart changes.
- **Ticket validation:** the one guarded cashier action (`cashier:operate`, `:881`) — but managers lack that permission in `lib/rbac.ts`, and any prior status can be marked picked up.
- **Cancellation:** missing entirely. **Receipt:** modal + `window.print()`, shown even for failed orders.
- **Refunds:** request sets a flag (no reason/amount/requester); authorize has no role check, no stock restore, free-text authorizer (§G).
- **Close/reconciliation:** `closeCashSession` (`:989-1040`) closes the first open session *of anyone*; variance = counted − theoretical notifies manager/owner if ≠0. Cash in/out (`:944-987`) targets the first open session; approver is a pre-filled free-text name anyone can type; store accepts negative amounts.
- **Catalog hole:** cashiers can edit product price/stock (§D S-07).

### F-D. Bartender — PARTIAL (queue works locally; isolation cosmetic)

4-stage queue (Pending→Accepted→Preparing→Ready) with 1 s wait timers and history (`BartenderWorkspace.tsx`). Defects: bar filter defaults to `'all'` (sees every bar's tickets regardless of `assignedBarId`); store transitions (`:1042-1142`) have **no status precondition, no permission check, no bar check** — prep can start from Pending, ready from anything, re-accept silently reassigns the bartender, and `ordersHandled` increments on every Ready call; cancelled/refunded-after-ready orders vanish from the queue silently; price/finance isolation is "not rendered" only — full prices/totals sit in client state; hands-busy practicality: large targets exist but the two-step accept→prepare with small text actions under service conditions was not usability-tested with real bartenders (UNVERIFIED — requires field test, §J).

### F-E. Staff — PARTIAL for tasks; pickup MISSING

Best-guarded flow in the app: own-task scoping, `canStaffModifyTask` (staff cannot cancel; approval-required completion routes to Pending Review + manager/owner notification + audit), task reports spawning issues, duty toggle, whitelisted profile edits.**But:** actor is always the *first* staff member (other staff members' tasks unreachable via role switch); **ticket pickup `#AV-` does not exist for staff** — no pickup UI, store denies staff (`cashier:operate` required), and `order`-category notifications are filtered out of the staff view; ticket formats drift (seed `#AV-41x` vs runtime `Ticket N`).

### F-F. Owner — PARTIAL; audit UI MISSING; CSV lossy

Dashboard/ledger/catalog/events/bars/team/settings/delegation/closure/CSV (`OwnerWorkspace.tsx`) all local. Defects: dashboard total **double-counts** (`Σ hourlySeries.sales + totalRevenue`, `:176-177` — fictional seed series ≈3.86M FCFA plus real orders); ledger is not event-scoped (cross-event leakage, dead `allowCrossEventVisibility` pref); organization settings do not exist; **audit logs are collected for a few flows, capped at 120 entries, excluded from all financial/admin actions, and rendered by no component**; post-closure "history" derives from mutable live state (editing products after closure rewrites history); CSV omits items/discount/session/refund-authorizer and quotes naïvely.

---

## G. Financial and Inventory Audit

### G.1 Financial integrity — findings

1. **Client-computed, caller-supplied totals.** Cart snapshots `unitPrice`; `createOrder` recomputes `subtotal − discount` (clamped ≥0) from supplied items (`averon-store.tsx:568-569`). No server re-pricing, no price versioning/effective-dating, no discount policy enforcement.
2. **No payment verification.** Cash: no tendered/change record. Orange Money: no provider call, transaction id, phone, or callback — "completed" is a checkbox's absence. Card (out of brief scope) present and equally mocked. Decide formally: cash+OM only (per brief) or Card in scope with a provider — today the UI silently offers three rails, one of which the business says it does not operate.
3. **Mutable, conflated records.** Order+payment+fulfillment share one object; refund **overwrites** `paymentStatus` in place (original Completed state lost; authorizer is a free-text name with no id/timestamp/reason/amount/provider ref). Any non-refunded order — even `Failed` — can be "refunded" (`cashSales` decremented, clamped at 0). Pickup can fire from any state. `Cancelled` is never assigned. There is no edit/delete-order affordance (good), but the whole ledger is a JSON blob editable in DevTools, and any role can reseed it away (`resetDemoData`).
4. **No idempotency.** Order id `ord-${Date.now()}`; reference `TX-${9489+orders.length}` and ticket number read from stale closure while the updater increments twice — a double-submit in one tick mints **duplicate reference + ticketCode**. No client mutation keys, no unique sequences. Retry-completion is the lone quasi-idempotent path (updater-side Completed guard).
5. **Cash-session math is denormalised and duplicated** in four places (create `:633`, retry `:752`, refund `:836`, movement `:960-961`); `theoreticalBalance` is a stored field, not derived from an immutable movement ledger. Session identity is "first cashier/first open session", not per-user-per-register.
6. **No audit trail for money.** `appendAudit` is never called by order/payment/refund/cash/stock/event/team paths; online actions discard even the sync summary. Notifications (mutable read flags) are the only trace.

**Required:** server-side order/payment service — DB re-pricing at commit; provider-verified payment intents (OM txn id, cash tendered); idempotency keys + DB sequences for `TX-`/`#AV-`; **append-only ledger** (refund = reversing entry referencing the original payment, with actor id, timestamp, reason); transition state-machine guards; per-cashier sessions with a unique-open-session constraint; dual control for cash movements (second authenticated approver, not typed text); server-written financial audit events.

### G.2 Inventory integrity — findings

- **Model:** one `Product` with `barId` + single `stock` (same drink at two bars = two SKUs); no `eventId`, batch, expiry, location, or transfer entity; catalog global across events.
- **Deduction** at payment completion (create/retry), before preparation; Failed/Pending deduct nothing. **Validation is UI-only** (cart caps); the store accepts unknown products, zero/negative quantities, cross-bar mixes, and quantity > stock — recording the sale while flooring stock at 0 (`Math.max(0, …)` `:618`). **Oversell is recorded, not rejected.**
- **Restoration: none.** Refund/cancel never returns stock; refunded drinks vanish permanently.
- **Negative stock** is reachable via `upsertProduct` (unguarded, accepts negative) and `reviewStockAdjustment` (writes unchecked `proposedQty`).
- **Adjustments:** approval overwrites stock with the *stale absolute* proposed value (`:1233`) — intervening sales are resurrected/lost; `requiresOwner` threshold uses the product price (which bartenders "must not see"); no timestamps on requests. **Rupture** zeroes stock immediately while its adjustment still awaits approval; approving the stale proposal resurrects stock. No transfer record (free-text only).
- **Concurrency scenario (two cashiers, last unit): FAIL on all topologies.** Same tab: both carts validate against stale render state, both sales succeed. Cross-tab: whole-state broadcast replacement loses one sale entirely. Cross-device: independent blobs oversell without bound. There is no atomic decrement, reservation, or optimistic-version check anywhere.

**Required:** `stock` per (event, bar, product) with atomic conditional decrement (`UPDATE … SET stock = stock - qty WHERE stock >= qty`) inside the order transaction; reject/waitlist on insufficiency; restoring stock movements on cancel/refund; adjustments applied as *deltas* against current stock with a version check; rupture as a status flag distinct from quantity; append-only stock-movement ledger (sale/adjustment/transfer/rupture/correction with actor, timestamps, before/after quantities).

---

## H. Offline and Realtime Audit

### H.1 Current architecture (honest summary)

IndexedDB whole-blob persistence + localStorage fallback genuinely work offline *for one device*. Cross-tab sync within one browser works via BroadcastChannel full-state replacement (online-gated). Everything beyond one browser is absent: no Supabase Realtime subscriptions (grep: zero), no server sync endpoint, no per-operation payloads, no merge/conflict logic, no encryption at rest. The README's "Settings → Simulate Offline Mode / Live-Offline toggle" **does not exist in the UI** (`setNetworkReachable` has no exposed setter) — only real browser offline/DevTools throttling works. The service worker bypasses `/_next/` chunks, so a cold offline launch depends on cached HTML referencing uncached JS (UNVERIFIED in practice).

### H.2 Scenario analysis

| # | Scenario | Current behaviour | Verdict |
|---|---|---|---|
| 1 | Cashier loses internet mid-order | Order created locally, stock deducted in-blob; **not broadcast** while offline | Works only if same browser/tab family; other device sees nothing |
| 2 | Cashier reconnects | `syncNow` pings `/api/health`, flips flags, broadcasts whole blob to other *tabs* | Other device: never (no server round-trip exists) |
| 3 | Bartender receives order | Same-browser tab: yes, on reconnect broadcast. Other device: no | **Broken for the real deployment topology** |
| 4 | Operation retried | Nothing is ever sent, so nothing duplicates — but "synced" is fabricated; no idempotency keys exist to dedupe a future real sync | False-success hazard |
| 5 | Two devices modify same inventory | Independent blobs from independent seeds | Permanent divergence, unbounded oversell |
| 6 | Manager adjusts stock while bartender processes | Cross-tab: absolute-qty overwrite + whole-state replace ⇒ lost updates | Last-writer-wins data loss |
| 7 | App closed with pending ops | Queue persists in blob and reloads | ✅ survives (storage failure modes swallowed silently) |
| 8 | Logout while offline ops queued | No real logout; data + queue remain for next user; `resetDemoData` would discard queue | Unsafe on shared devices |

### H.3 Recommended target architecture (Supabase-compatible)

Keep IndexedDB — but as a **per-entity operation log**, not a state blob:

```mermaid
flowchart LR
    DEV["Device<br/>IndexedDB: entity cache + outbox<br/>(op id = UUID idempotency key)"]
    API["Supabase<br/>Auth (sessions) · PostgREST/RPC<br/>RLS per org/event/role"]
    DB[("Postgres<br/>orders/payments ledger<br/>stock_movements · cash_sessions")]
    RT["Realtime<br/>postgres_changes per event/bar"]
    DEV -->|"online: flush outbox<br/>each op acked by server"| API
    API --> DB
    DB --> RT
    RT -->|"apply changes to cache<br/>version-checked"| DEV
    DEV -.->|"offline: queue ops locally<br/>UI marks 'pending sync' honestly"| DEV
```

Rules: every mutator becomes an idempotent operation (`clientOpId` UUID, unique constraint server-side); stock/payment mutations execute as single DB transactions with conditional decrements; Realtime channels scoped per event (and bar for bartenders) deliver order/stock/task changes to *devices*, replacing BroadcastChannel (which may remain as a same-browser optimisation only); conflicts resolved by server version/updated_at + explicit rules per entity (stock: server wins via conditional decrement result; tasks: field-level last-writer with audit); pending ops block confusing states in UI ("3 operations pending — will sync") and survive logout by being either flushed, explicitly discarded with confirmation, or held per-user in IndexedDB keyed by user id. Service worker should cache the app shell *including* versioned chunks (or use a network-first HTML + immutable-asset strategy) and surface update prompts instead of forced takeover during service.

---

## I. Deployment Checklist (Vercel + Supabase)

Concrete, ordered. Items marked ☑ are already true at audit time (verified live/Appendix 2).

- [ ] ☑ Vercel project `averon-` linked; production deployments succeed (latest Ready 2026-12-30, `https://averon-rho-six.vercel.app`); `vercel whoami` authenticated for this machine.
- [ ] ☑ `NEXT_PUBLIC_SUPABASE_URL` + `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` present in Production/Preview/Development on Vercel and locally (names verified; values never printed).
- [ ] ☐ Decide canonical GitHub org spelling (`neweradigitaleagency-tech` actual vs `neweradigitalagency-tech` in brief); confirm Vercel Git integration target branch/repo.
- [ ] ☐ Remove `output: 'standalone'` **or** formally adopt a containerised Node host — pick one deployment target; add `vercel.json` only if Vercel is the target.
- [ ] ☐ Add GitHub Actions CI: `npm ci`, `tsc --noEmit`, `eslint`, guardrail scripts, tests (new), `npm audit` gate; remove `eslint.ignoreDuringBuilds` once CI lint is mandatory.
- [ ] ☐ Supabase: promote reconciled schema into `supabase/migrations/` (timestamped, reviewed); CI `supabase db lint` + migration diff on a preview project; **drop or archive `staff_rls.sql` and the `todos` test migration from production** (drop live `public.todos` after confirming nothing reads it — nothing does).
- [ ] ☐ Supabase production hardening: Auth email confirmations on, password policy (length/complexity, breach check), SMTP provider configured, production `site_url` + redirect allowlist, session timeouts, MFA for Owner role, rate limits reviewed; storage buckets + policies if uploads become server-side.
- [ ] ☐ Secrets: `SUPABASE_SECRET_KEY` (service role) server-only (Vercel server env / Supabase functions), never `NEXT_PUBLIC_*`; rotate any key ever pasted into chat/tickets; enable secret scanning + push protection on the repo.
- [ ] ☐ Security headers (CSP, HSTS, frame-ancestors, Referrer/Permissions-Policy) via Next/Vercel config; remove `picsum.photos` image allowance.
- [ ] ☐ Observability: error reporting (e.g. Sentry or Vercel Observability) wired client+server; structured logs without financial PII/secrets; uptime check on `/api/health` (keep it unauthenticated and dependency-free).
- [ ] ☐ Backups/DR: Supabase PITR/backup schedule verified on the *production* project, restore drill performed and timed; migration rollback procedure documented; Vercel deployment rollback tested.
- [ ] ☐ Environments: separate Supabase projects (or at minimum separate branches) for dev/preview/prod; preview deployments must not share the production database; seed/demo data behind an explicit env flag, never auto-seeded in production.
- [ ] ☐ Remove AI Studio remnants from the deployed surface: `@google/genai`, `firebase-tools`, `GEMINI_API_KEY`/`APP_URL` env templates, `metadata.json`, `DISABLE_HMR` branch, `.aistudio/` artifacts (already gitignored — confirm prod build excludes them).
- [ ] ☐ Pre-launch game-day: two-device rehearsal (cashier + bartender on separate phones, Wi-Fi killed mid-service) before first real event (§K).

---

## J. Prioritized Implementation Roadmap

Complexity: S / M / L. "Depends on" lists blocking tasks. Every task ends at its acceptance criteria — feature claims without them caused most of §F's gaps.

### P0 — Critical blockers (no real event until done)

**P0-1 · Real authentication + server-side authorization**
- Description: Supabase Auth (email/password (+ recovery, confirmation)); session middleware protecting all routes except health/login; replace role dropdown and "first member with role" actor fabrication with the authenticated principal; enforce `rbac.ts` permissions in an API/RPC layer for every mutator (orders, refunds, cash, stock, prep, closure, team, products); profile-creation trigger from `auth.users`.
- Affected files: `lib/supabase/{client,server}.ts` (wire up), new `middleware.ts`, `lib/averon-store.tsx` (replace/hollow out), `components/layout/AveronShell.tsx`, `components/onboarding/RoleOnboardingFlow.tsx`, `app/layout.tsx`, `app/page.tsx`.
- Depends on: — (first task).
- Expected result: anonymous access impossible; Owner impersonation impossible; every privileged action authorized server-side.
- Acceptance: unauthenticated request to any data route ⇒ 401; cashier token cannot call refund/stock-approve/closure endpoints (403, tested); role switcher removed; invited users activate via expiring email link.
- Complexity: **L**

**P0-2 · Migration-ised, reconciled database schema**
- Description: Merge `averon_ecosystem_rls.sql` into timestamped migrations; delete/supersede `staff_rls.sql`; add `organization_memberships` (multi-org) + `event_memberships` (per-event role); policies for the six deny-all tables + comments/conversations/notifications writes; org-scope `audit_logs`/`notifications`; column-level WITH CHECKs (assignee status-only updates; approval only by owner/manager); explicit GRANTs; missing FK indexes; decide `todos` drop. Applied first to a preview Supabase project, policy-tested per role.
- Affected files: `supabase/migrations/*` (new), `supabase/averon_ecosystem_rls.sql`, `supabase/staff_rls.sql`, `supabase/config.jsonc` (production Auth hardening).
- Depends on: P0-1 (auth user model); parallel with P0-3 design.
- Expected result: `supabase db push` reproduces the schema from scratch; cross-org reads return empty for every role (tested).
- Acceptance: fresh-project migration + RLS test suite (per role × table) green; no table RLS-enabled without policies; recursion test on profile update policy passes.
- Complexity: **L**

**P0-3 · Commerce schema + transactional money/stock services**
- Description: Tables `bars`, `products`, `inventory` (event×bar×product), `stock_movements`, `orders`, `order_items`, `payments` (append-only ledger), `refunds` (reversing entries), `cash_register_sessions` (unique open per cashier/register), `cash_movements`, `preparation_tickets` (or order status machine), `event_closures`. RPC/service functions: create-order (DB re-price, discount policy, atomic conditional stock decrement, idempotency key, TX/ticket sequences), capture payment (cash recorded; OM verified via provider reference), refund-as-reversal with dual authorization, cash open/move/close with derived theoretical balance, prep transitions with status preconditions and bartender claim, stock adjustment as delta-with-version. Formally scope **Card out** (cash+OM per brief) or add a named provider.
- Affected files: new migrations; `lib/averon-store.tsx` POS/cash/stock actions (§F-C/D, §G); `components/roles/CashierWorkspace.tsx`, `BartenderWorkspace.tsx`, `CashierCatalogView.tsx` (remove cashier price/stock edit); `types/averon.ts`.
- Depends on: P0-1, P0-2.
- Expected result: two-cashier-last-unit scenario rejects the second sale atomically; double-submit creates one order; refund restores stock and appends a reversing entry; cash variance derives from the ledger.
- Acceptance: concurrency test (parallel RPCs) + idempotency replay test + refund-restores-stock test green; no client-supplied price ever trusted (test with tampered payload).
- Complexity: **L**

**P0-4 · Cross-device realtime + honest offline outbox**
- Description: Replace whole-blob BroadcastChannel sync with §H.3 design: per-entity IndexedDB cache + operation outbox (UUID idempotency keys), flush-on-reconnect with per-op ack, Supabase Realtime per event/bar channels, version-checked apply, honest pending-sync UI (incl. restoring the promised Simulate-Offline toggle against the real outbox), per-user cache keying so logout semantics are safe.
- Affected files: `lib/offline-sync.ts`, `lib/averon-store.tsx` (`commitState`/`syncNow`), `public/sw.js`, `components/pwa/*`, shell offline banner.
- Depends on: P0-1…P0-3 (server ops must exist to sync to).
- Expected result: cashier phone + bartender phone on separate networks see each other's changes in <2 s when online; offline orders queue and land exactly once on reconnect.
- Acceptance: two-device game-day script (§K) passes incl. scenarios H.2 #1–#8; duplicate-replay produces no duplicate order/payment/stock effect.
- Complexity: **L**

### P1 — Required before real-world event operations

**P1-1 · Audit trail that covers money and is visible**
- Server-written append-only audit for every financial/stock/admin/closure transition (actor id, action, entity, before/after); Owner audit UI; fix `resetDemoData` (remove in prod, or owner-only behind env flag + confirmation). Files: `lib/averon-store.tsx` (`appendAudit` callers), new audit views, `types/averon.ts`. Depends: P0-1/P0-3. Acceptance: every §G operation produces an audit row; Owner can filter by event/actor; audit rows immutable (no update/delete policies). Complexity: **M**

**P1-2 · Event lifecycle enforcement**
- Draft→Active→Closure Proposed→Closed(+reopen policy) enforced server-side; confirm-closure requires proposed state + privileged actor + checklist (no open orders/sessions, variance explained); `Closed` blocks trading; closure record table + snapshot reporting. Files: store closure actions, `OwnerWorkspace.tsx`, `ManagerWorkspace.tsx`, new migration (in P0-3). Depends: P0-3. Acceptance: confirm without proposal ⇒ 403; order on closed event ⇒ rejected; reopen (if allowed) is audited. Complexity: **M**

**P1-3 · Identity-correct role workspaces**
- Replace every "first member with role X" derivation with the authenticated user (cashier/bartender/manager/owner pickers at `averon-store.tsx:573-576,913,1046,1072,1101,1225,1310,1345` + workspace equivalents); per-cashier sessions; bartender queue scoped to assigned bar(s) with claim semantics; staff `#AV-` pickup queue; surface `order` notifications to staff. Depends: P0-1. Acceptance: two cashiers on two devices have separate sessions/carts; bartender sees only assigned bars; staff can validate pickup. Complexity: **M**

**P1-4 · Reporting correctness**
- Remove seed `hourlySeries` from production aggregates (fix double-count `OwnerWorkspace.tsx:176-177`); event-scope the ledger; closure snapshots frozen at close; CSV completeness (items, discount, session, refund authorizer) + proper quoting/escaping. Depends: P0-3. Acceptance: dashboard totals reconcile to the payment ledger to the franc; CSV round-trips in a spreadsheet. Complexity: **S–M**

**P1-5 · Security headers + input validation + dependency diet**
- Headers per §I; server-side schema validation (zod) on all mutators; remove `@google/genai`, `firebase-tools`, unused `class-variance-authority`/`@hookform/resolvers`/`tw-animate-css`/`@tailwindcss/typography` (verify each by import grep first); `npm audit fix` for remaining postcss/tar advisories; remove `picsum.photos` allowance, `metadata.json`, duplicate ESLint config (keep flat config; align `eslint-config-next` major with Next 15), duplicate `src/` assets. Depends: P0-1 (validation belongs server-side). Acceptance: `npm audit` 0 high; build + lint green with lint no longer ignored; headers present on production responses (curl check). Complexity: **M**

**P1-6 · CI + environments**
- GitHub Actions (install/tsc/lint/guardrails/tests/build/audit), preview Supabase branch per PR, deployment protection, remove `ignoreDuringBuilds` after P1-5. Depends: P0-2 (migration checks in CI). Acceptance: red lint/test blocks merge and deploy; preview URL uses preview DB. Complexity: **M**

### P2 — Important improvements

**P2-1 · Test suite** (see §10 of brief / below): unit (pricing, FIFO/status machines, variance), integration (RLS per role, RPC transactions, idempotency, concurrency), e2e multi-role multi-device (Playwright with two contexts + offline throttling). Stack: Vitest + Playwright + Supabase local/branch. Depends: P0-3 for meaningful coverage. Acceptance: §K scenarios automated except physical two-phone game-day. Complexity: **L**

**P2-2 · Staff/bartender field usability** — bartender queue for gloved hands (large touch targets, one-thumb confirm, audio/haptic cue on new ticket — needs UX validation with real bartenders; currently UNVERIFIED); staff pickup search by `#AV-`; low-stock alerts thresholds. Depends: P1-3. Complexity: **M**

**P2-3 · Uploads done properly** — server-side image handling (validated type/size, storage bucket + policies, virus-scan posture) replacing data-URL blobs in state. Depends: P0-2 storage design. Complexity: **M**

**P2-4 · Observability + DR drills** — error reporting, transaction tracing around payment RPCs, backup restore drill, rollback runbook (§I). Depends: P1-6. Complexity: **M**

### P3 — Future enhancements

**P3-1** Multi-event/multi-org owner console with consolidated reporting (now possible once P0-2 memberships land). **S–M** · **P3-2** Native OM provider integration (USSD push + callback reconciliation, automatic variance flags) replacing manual/simulated confirmation; Card gateway only if business formally rescopes. **M–L** · **P3-3** Inventory depth: batches/expiry, inter-bar transfers workflow, supplier/receiving flows. **M** · **P3-4** Offline maps/floor-plan collaboration polish, announcements targeting refinements. **S**

---

## K. Definition of Done (production-ready = all boxes true)

**Identity & access**
- [ ] No anonymous data access; every route except `/api/health` + login requires a session (401 otherwise, tested).
- [ ] Every privileged mutator enforces its permission server-side; cross-org and cross-event reads return nothing for every role (RLS test suite green, §J P0-2).
- [ ] Invitations, password recovery, and email confirmation work end-to-end with a real mailbox.

**Money**
- [ ] Order totals re-priced server-side; tampered-price request rejected (tested).
- [ ] Double-submit / retry / offline-replay produce exactly one order, one payment, one stock effect (idempotency tested).
- [ ] Orange Money payments carry a provider reference and confirm asynchronously; cash payments record tendered/change; Card either formally in scope with a gateway or absent from UI.
- [ ] Refund = authorized (distinct actor), reasoned, reversing ledger entry; stock restored; original payment unchanged.
- [ ] Cash session: one open per cashier/register; theoretical balance *derived* from movements; variance explained before close; movements dual-approved.
- [ ] Every financial transition has an immutable audit row (actor id + timestamp + before/after), viewable by Owner.

**Inventory & preparation**
- [ ] Last-unit concurrent sale: exactly one succeeds (automated concurrency test).
- [ ] Cancel/refund restores stock via reversing movement; adjustment approval applies delta-with-version (stale proposal cannot resurrect stock — tested).
- [ ] Bartender claim prevents duplicate preparation; transitions reject invalid prior states; queue scoped to assigned bar(s).

**Offline & realtime (two real devices)**
- [ ] Cashier offline → order queues → reconnect → bartender (other device) receives it once; manager stock adjustment during bartender prep causes no lost update (game-day script).
- [ ] App kill + relaunch with pending ops preserves them; logout with pending ops has explicit, safe semantics.
- [ ] UI never claims "synced" without a server ack.

**Lifecycle & reporting**
- [ ] Event closure: propose → confirm (privileged, checklist) → trading blocked → immutable closure record + frozen snapshot; dashboard totals reconcile to the ledger; CSV complete.

**Platform**
- [ ] CI gates: `tsc`, lint (not ignored), guardrails, tests, build, `npm audit` (0 high) on every PR; preview envs isolated from prod DB.
- [ ] Security headers on all responses; secrets server-only and rotation-tested; error reporting live.
- [ ] Backup restore drill completed on production project; rollback procedure rehearsed.
- [ ] Seed/demo data impossible in production (env-gated); `todos` test table gone from prod DB.

**Field acceptance**
- [ ] Full game-day rehearsal on two phones + one tablet over venue Wi-Fi with mid-service connectivity loss, signed off by Owner + one Event Manager + one Bartender.

---

## L. Final Recommendation

1. **Can Averon currently be deployed?** It already is deployed (Vercel production, builds green) — as a demo. It must not be presented or used as an event-operations system in its current state.
2. **Can it safely handle a real event? No.** One device could theatre-run a rehearsal; the moment a real cashier phone and bartender phone are involved, orders stop flowing, money and stock diverge silently, and anyone holding the link can act as Owner and erase the ledger. The five most important problems are the §A P0 list: (1) no auth, (2) no server persistence/sync, (3) client-side, unaudited, non-idempotent money handling with simulated Orange Money, (4) oversell-by-design inventory, (5) an unapplied, internally broken SQL blueprint missing the entire commerce schema — plus the applied-live stray `todos` table as its emblem.
3. **What should be implemented first?** P0-1 (auth + server-side authorization) — every other fix assumes a known actor. In parallel, P0-2 schema reconciliation can proceed (its test suite defines the authorization contract P0-1 enforces).
4. **Recommended order of execution:** P0-1 → P0-2 → P0-3 → P0-4 → P1-1…P1-6 (audit trail, lifecycle, identity-correct workspaces, reporting, headers/validation/deps, CI) → game-day (§K) → P2 (tests already begun in P0 acceptance criteria, field usability, uploads, observability/DR) → P3 enhancements. Do not reskin, add features, or chase P2/P3 polish before P0 closes — the UI is already ahead of its backend by a wide margin.

---

## Appendix 1 — Verification commands executed (actual results, 2026-12-31)

| Command | Result |
|---|---|
| `git status / log / remote -v / branch` | Clean except untracked `components/text 1` (the brief). HEAD `fafd75d`, `main` → `origin/main`. Remote `https://github.com/neweradigitaleagency-tech/Averon-.git`. 89 tracked files. |
| `npx tsc --noEmit` | **Exit 0**, no output. |
| `npm run lint` (`eslint .`) | **Exit 0**, no findings. (Note: `next build` *skips* linting via `eslint.ignoreDuringBuilds: true` in `next.config.ts:8-10` — build log line "Skipping linting".) |
| `npm run test:shell` | **PASS** — all guardrail checks (shell dimensions, 44px targets, safe-areas, scroll-to-top, theme sync). |
| `npm run test:i18n` | **PASS** — all checks (dictionary, locale persistence, shell/settings wiring). |
| `npm run build` | **Exit 0** — Next 15.5.31, compiled 12 s, types valid. Routes: `/` static (167 kB, 270 kB first load), `/api/health` dynamic, `/manifest.webmanifest`, `/icon.png`, `/_not-found`. Lint skipped (see above). |
| `npm audit --json` | **Exit 1** — 1056 total deps; **2 high** (`postcss <=8.5.22`, `tar <=8.2.0`), **10 moderate**, 0 low/critical (12 total). |
| `vercel whoami` / `--version` | Authenticated as `neweradigitaleagency-tech`; Vercel CLI 69.11.1. |
| `vercel project ls` | `averon-` → `https://averon-rho-six.vercel.app`, updated 2026-12-30T15:54Z, Node 26.x (among 7 projects on the account). Local `.vercel/project.json` links this checkout to `averon-`. |
| `vercel ls averon-` | Recent production deployments mostly **Ready** (several on 2026-12-30/31, ~47–58 s builds); one recent **Error** deployment observed. |
| `vercel env ls` (prod/preview/dev) | Exactly 2 vars in all environments: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (type Config, created ~1 d before audit). No secret/service-role var on Vercel. |
| `npx supabase projects list` | **Did not complete** — produced no output within 120 s and was left running in background at audit time; treated as UNVERIFIED CLI auth (Appendix 2). Env key names locally: `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, `VERCEL_OIDC_TOKEN` (`.env.local` gitignored + untracked, verified via `git ls-files`/`git check-ignore`). |

## Appendix 2 — Live verification log & limitations

**Verified live (read-only, publishable key only, no secret values accessed or printed):**

- Vercel: account, project linkage, production URL/status, recent deployment outcomes, env var *names* per environment (above).
- Supabase Auth public settings endpoint (`GET /auth/v1/settings`): `disable_signup = false` (sign-ups enabled), `external.email = true`, all tested OAuth providers `false`, anonymous users `false`. (Property values beyond these flags were not needed and are not reported.)
- Supabase REST: OpenAPI schema enumeration (`GET /rest/v1/`) correctly requires a **secret** API key (401 "Secret API key required") for `sb_publishable_…` keys — so the full live table list cannot be enumerated anonymously. Direct anon probe of the test table succeeded: `GET /rest/v1/todos?select=id&limit=1` → `200 [{"id":1}]`, proving the `todos` migration **is applied** to the live project and is anon-readable per its `USING(true)` policy.

**UNVERIFIED — exact verification required (do not guess these in planning):**

1. *Full live schema inventory* (which of the 19 ecosystem tables, views, buckets, functions exist; RLS enabled?; policies as written?): run, with a **secret/service-role credential held only by the operator** (never pasted into chat): `supabase migration list --linked` and `supabase db diff` against the repo, or SQL `select tablename, rowsecurity from pg_tables where schemaname='public'` + `pg_policies` dump. Then compare against §E.
2. *Anon/authenticated access per ecosystem table* (deny-all prediction in §D S-06, profiles recursion): authenticated probes per role once P0-1 exists; until then, server-side SQL/`pg_policies` review suffices.
3. *Supabase CLI login state* on this machine: `supabase projects list` hung without output during the audit (background process left running; kill if still alive). Operator action: `supabase login` (browser flow) then re-run; link with `supabase link --project-ref <ref>` (ref visible in the Vercel env URL hostname — value not reproduced here).
4. *GitHub canonical org*: brief (`neweradigitalagency-tech`) vs configured remote/Vercel (`neweradigitaleagency-tech`) disagree in spelling. Verification: `gh repo view` under each spelling / GitHub UI; fix the wrong reference (docs or remote) deliberately.
5. *Cold-offline PWA launch* (SW `/_next/` bypass): two-minute manual test — install PWA, kill network, hard-refresh — on a real phone.
6. *Bartender hands-busy usability* and *venue Wi-Fi behaviour*: only a field game-day (§K) can verify.

**Method note.** Static findings were traced in code (store actions, RBAC, SQL files, configs, import greps), not taken from the README — where README and code disagree (Simulate-Offline toggle, "synchronized in real time", Card scope, closure enforcement), this report follows the code and flags the doc drift as a finding (§F, §H).

## Appendix 3 — Environment variable inventory (names only)

| Variable | Referenced in | Class | Notes |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `lib/supabase/client.ts:5`, `server.ts:8`; Vercel (all envs); local `.env.local` | Public | Client factory is dead code today. |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | `lib/supabase/client.ts:6`, `server.ts:9`; Vercel (all envs); local | Public (publishable) | `sb_publishable_…` format (verified by prefix kind only). |
| `SUPABASE_SECRET_KEY` | `.env.example:15` (commented) only | Server-only (planned) | Not present/used anywhere; introduce only server-side (P0). |
| `VERCEL_OIDC_TOKEN` | local `.env.local` only | Dev/Vercel-only | Unused by app code (build/deployment plumbing). |
| `GEMINI_API_KEY` | `.env.example:4` only | Optional/dead | AI Studio remnant; zero code usage. Remove from templates (P1-5). |
| `APP_URL` | `.env.example:9` only | Optional/dead | AI Studio remnant; zero code usage. |
| `DISABLE_HMR` | `next.config.ts:30` | Dev-only | AI Studio HMR kill-switch; harmless on Vercel, remove with remnant cleanup. |

*End of audit.*
