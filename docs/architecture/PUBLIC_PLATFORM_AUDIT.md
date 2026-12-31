# Averon — Public Platform & Multi-Organization Architecture Audit

| Field | Value |
|---|---|
| Date | 2026-12-31 |
| Baseline | **Working tree of 2026-12-31, including uncommitted changes** (HEAD is still `fafd75d`; the transactional backend described here is uncommitted). File evidence is from disk, not HEAD. |
| Type | **Audit only.** No application code was modified, no migration was generated or applied, nothing was deployed, no data was deleted. The only file this audit creates is this document. |
| Prior evidence base | `docs/audits/PRODUCTION_READINESS_AUDIT.md` (pre-implementation audit) and `docs/audits/IMPLEMENTATION_STATUS.md` (backend-out-of-auth implementation record). Those are treated as history, not as current-state evidence; every load-bearing claim below was re-verified against the working tree or the live project. |
| Method | Full code trace (store, API routes, server layer, migrations, config), two parallel read-only inventories (routes/auth/state/i18n/SW; DB/RLS/service-role boundary), and live read-only probes against the hosted Supabase project with the publishable key (existence checks only — see §3 and Appendix A). Modern Web Guidance searches were attempted for form/dialog/service-worker patterns; the tool produced no output in this environment (killed after timeout), so UI recommendations in §10 rest on platform fundamentals plus the design-engineering principles the founder asked to apply (motion frequency budgets, easing, press feedback, reduced motion) — retrieved-guide claims are **not** made. |
| Legend | **[Vérifié]** = traced in code or probed live · **[Hypothèse]** = plausible but unconfirmed · **[Recommandation]** = proposed target, not implemented. |

**Verdict in one paragraph.** Averon's business core is unusually ready for a public multi-organization platform: transactional RPCs, append-only money/stock ledgers, org/event memberships, org-scoped RLS policies for authenticated users, and an idempotent offline outbox already exist and must be preserved. What does **not** exist is an identity boundary: there is no Supabase Auth session anywhere, and every HTTP entry point trusts a client-supplied `actorId` — including a snapshot endpoint that hands any anonymous caller every organization's members, orders, cash and messages. **Averon must not be exposed publicly (and the current working tree must not be deployed) until P0/P1 below close that boundary.** The path there is mostly additive: swap one actor-resolution point per endpoint, add auth/public routes, and reuse the workspace components behind session gating.

---

## 1. Executive summary

**Assets to preserve (verified):** Next.js 15 App Router + React 19 + TypeScript; Tailwind v4 design system; the five role workspaces; POS / bar-prep / inventory / cash workflows implemented as Postgres RPCs (`create_order`, payments, prep, cash, stock, closure); organization + event memberships with per-event roles; server snapshot + IndexedDB cache + operation outbox with `client_operations` deduplication; EN/FR i18n in the authenticated chrome; PWA shell.

**Blockers before any public exposure (P0/P1):**

1. **No authentication at all.** Grep: zero `signIn|signUp|getSession|getUser|onAuthStateChange` in app code. The only "identity" is a demo actor dropdown (`components/layout/AveronShell.tsx:690-714`) backed by forgeable `localStorage` UUIDs. `@supabase/ssr` clients exist (`lib/supabase/client.ts`, `server.ts`) but are imported nowhere.
2. **`/api/state` leaks everything to anonymous callers** (detailed §5): full member roster with emails/phones, 500 orders per org with totals and OM references, cash sessions/movements, all conversation bodies, audit logs — for **every** organization, by iterating one query parameter. It also falls back to an *owner-privileged view* when the actor is unknown.
3. **`/api/ops`, `/api/uploads`, `/api/payments/om/callback` accept caller-claimed identity**; the OM callback has no signature verification and can mark orders paid; `bootstrapOrganization` creates orgs and attaches owners by email with no proof of control.
4. **Service-role is the de-facto authorization layer** while RLS (well-written for `authenticated`) is bypassed on the entire app path. The service-role key must never be treated as identity proof (founder rule A).

**Non-blockers but required for the target:** public/marketing and auth routes (none exist — `/` renders the workspace for anyone); owned-vs-joined organization separation in UI; an invitations system (none exists); per-user offline keying; Realtime subscriptions (publication exists, client polling only); public-surface i18n.

---

## 2. Current architecture (verified)

### 2.1 Routes and components

```
app/
  layout.tsx        root layout (lang="en" hardcoded; inline locale/theme bootstrap)
  page.tsx          renders <AveronApp/> unconditionally — the ONLY page
  manifest.ts       PWA manifest (start_url/scope "/")
  api/health/route.ts            GET {ok, ts} — unauthenticated probe (correct)
  api/state/route.ts             GET snapshot — UNAUTHENTICATED (see §5)
  api/ops/route.ts               POST operations — body-actor trust (see §5)
  api/uploads/route.ts           POST upload gate — member-existence only
  api/payments/om/callback/route.ts  POST — UNAUTHENTICATED, no signature
```

- No route groups, no `(public)`/`(auth)`/`(app)` split, no nested pages, no server actions, **no middleware/proxy file** (globs verified). All navigation is in-state tabs keyed by role (`components/AveronApp.tsx`).
- 28+ files carry `'use client'`; the app is effectively an SPA. Only layout/page/manifest/health are server components.

### 2.2 State, persistence, synchronization (verified)

- **Single context store** (`lib/averon-store.tsx`, ~2,065 lines): `dispatch()` = optimistic local updater + append `OutboxRecord` + `BroadcastChannel` post + `flushOutbox()`. `flushOutbox()` POSTs ≤50 ops to `/api/ops`; server-acked ops (success or per-op error) leave the outbox, errors toast, then a snapshot refetch reconciles (server wins). HTTP 503 keeps ops queued.
- **Snapshot:** `GET /api/state?actorId&organizationId&eventId` → `lib/server/snapshot.ts:buildSnapshot` (~25 queries, whole-org state, caps: orders 500, audit 200…). Client polls every **20s** + on `online`/`visibilitychange`. `BroadcastChannel('averon_realtime_sync_v2')` mirrors same-browser tabs only (full-state replace).
- **Offline storage v2** (`lib/offline-sync.ts`): IndexedDB `averon_offline_db` v2, single `workspace` store, keys `averon_cache_v2` / `averon_outbox_v2` (+ localStorage mirrors). **Device-global, not per-user/per-org** — switching org does not clear cache/outbox; cross-account bleed on shared devices is possible until cleared.
- **Fallback honesty:** if `/api/state` is unavailable/`ready:false`, `backendReady=false` and the UI runs on seed/cached demo data with a visible banner (shell). Empty-but-migrated DB → `emptyState()` + onboarding bootstrap. `resetDemoData` is disabled once connected.

### 2.3 Authentication (verified: none)

- Actor = a `<select>` of team members; role switches pick the first member of that role (`setActiveRole`, plus first-of-role fallbacks in 15+ locations). `localStorage` keys `averon_actor_v1`, `averon_org_v1`, `averon_event_v1` are the entire "session".
- Onboarding (`RoleOnboardingFlow.tsx`, an 11-step shell modal, hardcoded English): demo OTP constant `428910` — now enforced, but it is **displayed in its own error message** and no email is sent; SSO buttons toast "does not sign you in" and skip OTP; invite links point to a **`/join` route that does not exist**; finishing instantly creates invited members as active.
- No logout semantics: settings "logout" is a toast; staff logout toggles duty status. Cache + outbox survive "logout" untouched.

### 2.4 Demo data and hardcoded identities (verified)

- `lib/seed-data.ts`: demo org/events (AfroNation…), 8 named members with realistic emails/phones, fictional orders/tasks, fictional `hourlySeries` (≈3.86M FCFA). In production paths its preference/delegation defaults are merged under DB values (`snapshot.ts` `seedDefaults`); its content never reaches a migrated DB but is the cold-start/fallback state.
- `supabase/seed.sql`: fixed-UUID demo org/event/bars/products/members (`@averon.demo`) — local-dev only, never required in production.
- Hardcoded authorizer display strings remain in two refund buttons (store ignores the parameter and uses the real actor — misleading UI, §10); first-member-of-role fallbacks persist across shell/workspaces/server snapshot.
- **No automatic deletion of any of this is proposed** (§8): demo artifacts are quarantined by environment, not purged.

### 2.5 Internationalization (verified)

- `lib/i18n.ts`: `Locale = 'en' | 'fr'`; typed `COPY` with namespaces `nav`, `roles`, `titles`, `shell`, `common`, `settings`, `workspaces`. Resolution: localStorage → saved prefs → `navigator.language` → `en`; pre-hydration script sets `<html lang>` client-side; server renders `lang="en"`.
- Used by: shell, app titles, role dashboards (owner/manager/cashier/bartender rich; staff thin), settings, PWA button. **Not used by:** onboarding + all onboarding config (hardcoded English), catalog/tasks/staff sub-views, charts, API errors, metadata/manifest. An anonymous public visitor today would get English, client-resolved language, and no localized metadata — the public surface needs its own namespace + server-side negotiation (cookie/`Accept-Language`) and localized metadata (§10).

### 2.6 Service worker / PWA (verified)

`public/sw.js`: precaches `/`, manifest, icons (cache `averon-pwa-v3`); `skipWaiting()` + `clients.claim()` (forced takeover, **no update prompt/flow**); fetch bypasses non-GET/cross-origin/`/_next/`/`/api/`; navigations network-first with fallback to cached request or `/`; other GETs stale-while-revalidate (unbounded). Registered only inside `AveronApp` — i.e. after reaching the workspace. `manifest.ts`: `start_url/scope: "/"`, standalone.

Risks for public routes: offline fallback serves the cached **workspace** for unknown URLs; precached `/` may show the demo shell anonymously offline; install launches into `/` (workspace, not landing); forced takeover can strand stale public pages. Addressed in §9.

---

## 3. Database reconciliation (live vs local) — verified 2026-12-31

Live probes used the publishable key via supabase-js (existence = HTTP 200 vs `PGRST205` 404). Anon row visibility is **not** a row count (deny-all RLS tables return `[]` regardless) — true counts require the operator queries in Appendix B.

| Object | Live today [Vérifié] | Local migration defines | Status |
|---|---|---|---|
| Legacy blueprint tables (19: `organizations`, `events`, `user_profiles`, delegations, spaces, tasks, issues, conversations, messages, announcements, notifications, prefs, `audit_logs`, …) | Existed with empty anon views earlier on 2026-12-31; `user_profiles` **now 404** | — (deleted blueprints) | **Reconciled away** — the production migration's guard dropped them (they were empty when it ran, per the guard's abort-if-nonempty logic) |
| `20261231120000_averon_production_schema.sql` (37 tables, RPCs, RLS) | `app_members`, `bars`, `products`, `orders`, `organizations`, `events` all **exist (200)** | — | **Applied** [Hypothèse: applied by the operator between audit sessions via `db push` or SQL editor; this audit did not apply it] |
| `20261231120100_drop_todos_test.sql` | `public.todos` **still exists with its seed row** (`[{"id":1,…}]`) | Drops `todos` | **Not applied** — confirm with `supabase migration list` (App. B) |
| `supabase/config.jsonc` Auth settings | Local template only (signup on, **confirmations off**, password min 6/no classes, no prod SMTP, `site_url` localhost) | Hosted project settings are **not in repo** | **Unverified live** — must be checked in Dashboard before P1 (Appendix B) |

**Schema drift to note:** the applied production schema matches the local file by construction (existence probes), but column-level drift cannot be proven with publishable-key access. `supabase db diff` / migration list (operator, Appendix B) is the authoritative check.

**Risks of any further `db push`:** (1) running migration 2 only drops `todos` (safe, intended); (2) re-running migration 1 is `IF NOT EXISTS`-tolerant but the reconciliation guard keys on `user_profiles`+absence of `app_members` — now inert; (3) **backup first** (Supabase PITR/backup or `pg_dump` via operator) before *any* further push — the guard protects against nonempty-legacy drops, not against operator error generally; (4) confirm `SUPABASE_SECRET_KEY` is set in Vercel before deploying code that needs it — local `.env.local` contains only URL/publishable/OIDC names; Vercel env names verified earlier contained only the two public vars (secret presence **unverified**, App. B).

---

## 4. Target architecture

Principles (founder-validated): preserve RPCs/outbox/workflows (§2 assets); identity is server-verified before any data access; organization isolation by membership (never by client parameter); demo data quarantined, never deleted automatically; every phase shippable behind the previous one.

```mermaid
flowchart TD
    PUB["Public (no auth)<br/>Homepage, features, pricing<br/>Server components, static/ISR<br/>app/(public)"]
    AUTH["Auth<br/>/login /signup /reset-password /join?invite=<br/>Supabase Auth + Resend email"]
    WS["Workspace (session required)<br/>/app — owned/joined orgs<br/>/app/[orgId]/events/[eventId] — role workspaces"]
    MW["Middleware (proxy.ts)<br/>protect /app + /api/state|ops|uploads<br/>allow public, /api/health, OM callback"]
    API["API layer (service-role, server-only)<br/>actor = session member (auth_user_id)<br/>role re-derived from memberships"]
    DB[("Postgres + RLS<br/>RPCs · ledgers · audit")]
    RT["Realtime subscriptions<br/>(per org/event channels, RLS-aware)"]
    PUB --> MW
    AUTH --> MW
    MW --> WS
    WS --> API
    API --> DB
    DB --> RT
    RT -.-> WS
```

### 4.1 Routing plan [Recommandation]

| Zone | Routes | Rendering / guard |
|---|---|---|
| Public | `/`, `/features`, `/pricing`, `/about` (final sitemap in P2) | Server components, no store, no SW workspace precache; localized metadata |
| Auth | `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/join` (invite accept, token in URL) | Client forms over Supabase Auth; Resend-delivered mail links |
| Workspace | `/app` (personal home: owned/joined sections), `/app/[orgId]`, `/app/[orgId]/events/[eventId]` + existing in-state role tabs beneath | Session required (middleware); org/event from URL (shareable, back-button correct); membership re-verified server-side per request |
| API | `/api/state` (session-scoped snapshot), `/api/ops` (session actor only), `/api/uploads` (session + storage policy), `/api/payments/om/callback` (provider signature only), `/api/health` (public probe) | Service-role inside, **session identity at the boundary** |

### 4.2 ERD (target deltas over today's schema) [Recommandation]

```mermaid
erDiagram
    auth_users ||--o| app_members : "auth_user_id (nullable→linked, unique)"
    app_members ||--o{ organization_memberships : "member of"
    organizations ||--o{ organization_memberships : "has"
    organizations ||--o{ events : "owns"
    app_members ||--o{ invitations : "invited_by / accepts"
    organizations ||--o{ invitations : "invites into"
    app_members ||--o{ event_memberships : "assigned"
    events ||--o{ event_memberships : "staffed by"
    events ||--o{ bars : "hosts"
    bars ||--o{ products : "sells"
    events ||--o{ orders : "traded in"
    orders ||--o{ order_items : "contains"
    orders ||--o{ payments : "settled by (append-only)"
    products ||--o{ stock_movements : "tracked by"
    app_members ||--o{ audit_logs : "actor"
```

Existing tables (37) are unchanged by this target except: new `invitations` table (§4.4), `app_members.auth_user_id` becomes populated (already columned), and policy/function hardening (§5). No table drops are proposed.

### 4.3 Ownership model [Recommandation]

- **Owned** = `organization_memberships.role = 'owner'` for the session member; **Joined** = any other membership role. The personal workspace (`/app`) renders two explicit sections from exactly this derivation (today derivable in SQL, absent in UI/snapshot).
- Creator-on-create: `bootstrapOrganization` successor runs **authenticated**: creates org + owner membership for the session member in one transaction.
- **Ownership transfer:** new RPC `transfer_ownership(actor, org, target_member)` — actor must be current owner, target must be an org member; swaps roles atomically (exactly-one-owner invariant enforced by a partial unique index `one owner per org` **or** an `organizations.owner_member_id` column — audit recommends the column + membership role kept in sync by RPC, decided in P3 design review); audit-logged; old owner becomes `manager` (configurable). Multiple owners today are possible in schema — P3 must either grandfather (document) or constrain; no silent rewrite.
- Global `app_members.role` becomes deprecated display info; authorization always derives from memberships (its fallback use in `event_role()`/`averon_actor_role()` is removed in P1/P6, §5).

### 4.4 Invitations [Recommandation]

New table (migration in P4, **not in this audit**): `invitations(id, organization_id, event_id NULL, email, role, intended_event_role NULL, token_hash, expires_at, revoked_at, invited_by, accepted_by, accepted_at, created_at)` with RLS (org owner/manager read/write; accept via service function after session + email-match proof). Flow: owner/manager creates → Resend email with one-time link → invitee signs up/logs in → `/join?token=` verifies hash+expiry → memberships inserted (org + optional event) → invite marked accepted. Expiry (e.g. 7 days) and revocation (owner/manager) are first-class states; pending invites list + resend/revoke UI in org settings. This replaces today's instant `addTeamMember` (kept for already-authenticated users added by an owner, still owner-gated).

---

## 5. Security & RLS plan

### 5.1 Service-role inventory (verified) and required authorization

| Call site | Today | Required (target) |
|---|---|---|
| `lib/supabase/service.ts` `getServiceClient()` | `SUPABASE_SECRET_KEY \|\| publishable` — **silent fallback** to publishable key | Fail closed in production when secret missing; log loudly in dev |
| `GET /api/state` (`app/api/state/route.ts` → `snapshot.ts`) | **No auth.** Any `organizationId` dumps the tenant; unknown actor ⇒ owner-privileged view; bartender price redaction bypassable by omitting `actorId` (and order prices/totals unredacted regardless) | Session required; org list = session member's memberships only; actor from session; bartender redaction keyed to verified role and extended to item prices/totals |
| `POST /api/ops` (`route.ts` + `ops.ts:loadActor`) | Body `actorId` trusted as identity; role re-derived (good) but identity unproven; dedup pre-check returns stored results pre-auth; `bootstrapOrganization` open | Session actor (body `actorId` ignored/asserted equal); dedup scoped `(actor_id, op_id)` checked after auth; bootstrap → authenticated org creation only |
| `POST /api/uploads` | Member-existence check on claimed `actorId`; caller-declared MIME incl. SVG; caller-raised size cap | Session actor; server-side mime sniffing; move to Storage bucket + RLS policies (P2/P6) |
| `POST /api/payments/om/callback` | **Unauthenticated**; impersonates order's cashier; any `om_reference` (leaked by `/api/state`) can confirm payment + deduct stock | Provider signature/HMAC + timestamp/replay window **before** any RPC; until credentials exist: disable endpoint or gate behind cashier session (P0 decision) |
| RPC layer (`averon_require_role(p_actor)`) | `p_actor_id` is a caller parameter; `EXECUTE` granted to all `authenticated` incl. internal helpers | Assert `p_actor_id = current_member_id()` when `auth.uid()` present; `REVOKE EXECUTE` on internal helpers from `authenticated`; keep service-role server path |
| Dead code | `lib/supabase/client.ts`/`server.ts` (`@supabase/ssr`) imported nowhere | Become the real session clients in P1 (browser + server cookie handling) instead of dead files |

### 5.2 `/api/state` — the priority hole (detailed)

Verified enumeration by a single anonymous GET (no params → first org + **all** org names; iterate `organizationId` for every tenant): member emails/phones/roles, order totals + `om_reference` values + ticket codes, cash sessions/counts/variance and movements, stock adjustments, tasks/comments/reports, spaces, issues, **full message bodies of all conversations**, announcements, audit-log summaries, notifications with everyone's read state, any member's preferences by supplying their `actorId`. Those harvested member UUIDs then satisfy `actorId` on `/api/ops` and `/api/uploads`; harvested `om_reference` satisfies the OM callback. **Hiding the UI behind a login page changes none of this** — the fix is boundary identity (above), sequenced P0-mitigation → P1-session → P6-hardening:

- **P0 (pre-exposure containment, recommendation):** do not deploy the working tree publicly; consider interim environment kill-switches (require membership-proven `actorId` even in demo — still forgeable, so treat as delay only, never as a fix), and disable/gate the OM callback + `bootstrapOrganization` until signatures/session exist.
- **P1:** session-derived actor; snapshot scoped to session memberships (owned+joined orgs only); remove owner-fallback role derivation.
- **P6:** direct-client RLS tightening (below), Realtime with RLS, per-actor dedup scoping, audit of service-role call sites in CI (grep gate).

### 5.3 RLS posture (verified today vs target)

Today's migration already enables RLS on all 37 tables with org-scoped `authenticated` policies (session helpers `current_member_id()`, `is_org_member`, `event_role`), SELECT-only commerce policies (writes via RPC), deny-all `ticket_counters` and policy-less `client_operations` (service-only, correct). Gaps to close in P1/P6 [Recommandation]: remove `event_role()` global-role fallback (cross-tenant owner satisfaction); tighten `orgs_insert_authenticated`/`members_insert_authenticated` (`WITH CHECK (true)`) — after P3 these inserts must go through authenticated RPCs (org bootstrap, invite accept) rather than open table inserts; restrict `members_update_self_or_admin` columns (prevent role self-escalation via direct PostgREST — today harmless only because the app never grants direct client access; the moment Realtime/direct reads arrive it matters); revoke helper `EXECUTE`; add `invitations` policies (§4.4). No policy currently constrains `anon` — correct, provided no `anon` grants/access are ever added and PostgREST exposure stays behind the API layer until P6 review.

---

## 6. Authentication and routing plan [Recommandation]

1. **Provider:** Supabase Auth, email+password, open registration. Hosted-project settings to set/verify in P1 (they live in Dashboard, not `config.jsonc`): email confirmations **on**, password min length 12 + breach/class requirements per platform policy, production `site_url` + redirect allowlist (`/reset-password`, `/join`), SMTP via **Resend** (custom SMTP host/port/API key or Resend-as-SMTP; verify sending domain first), session JWT/refresh defaults reviewed, MFA available for owners (enforce in P7 if founder requires).
2. **Session on server:** `@supabase/ssr` server client + refresh in middleware; `getUser()` (verifies JWT) — never trust client-claimed user ids. Middleware matcher: protect `/app/:path*`, `/api/state`, `/api/ops`, `/api/uploads`; allow `/`, marketing, `/login|signup|forgot|reset|join`, `/api/health`, OM callback (signature-gated instead).
3. **Identity linking:** trigger/RPC on first session: resolve `app_members` by `auth_user_id`, else by **verified** email claim (unique lower-email index exists), else create member; never link by client-supplied email string. All ops then take actor from session; `loadActor` becomes session→member lookup; `p_actor_id` assertions per §5.1.
4. **Flows:** signup → confirm email (Resend) → session → personal workspace (create/join org) → role onboarding **replaces** demo OTP/SSO modal (that component's visual steps may be reused as post-login setup, its verification logic deleted); password reset via Resend mail → `/reset-password`; invite accept via §4.4; real `signOut` (clears session + per-user offline stores, §9).
5. **Public pages** must render with zero workspace data fetching: no `/api/state`, no store provider, metadata localized, `robots` sane, marketing CTAs to `/signup`/`/login`.

---

## 7. Component reuse map (verified)

| Area | Reuse as-is | Adapt | Replace / new |
|---|---|---|---|
| Brand/UI primitives (`AveronLogo`, `averon-button`, icon button) | ✅ public + app | Add `href` variants for CTAs | — |
| Charts (MetricCard, ChannelSplitBar, spline, gauges) + `StationPerformanceTable` | ✅ (props-only; sample data publicly) | — | — |
| Shell (`AveronShell`) | Nav/badges/banners patterns | Remove actor <select> (session user menu instead), org switcher → owned/joined model (§4.3), offline banner retained | Public header/footer is new (marketing layout reusing primitives) |
| Role workspaces (Owner/Manager/Cashier/Bartender/Staff + shared views) | ✅ behind session, unchanged RPC/store contracts | URL context props (org/event), pickup/closure flows unchanged | — |
| Onboarding flow (11 steps) | Visual structure only | Post-login setup steps (profile, first org) | OTP/SSO/invite logic deleted; real signup/reset/join pages new |
| PWA (`ServiceWorkerRegister`, install button/hook) | Install UX | Locale as prop for public use; SW scope split (§9) | Public pages must not register workspace SW behavior blindly |
| i18n (`COPY`) | Authenticated chrome namespaces | Add `public` + `auth` namespaces; server locale negotiation (cookie/`Accept-Language`); localize metadata/manifest | Onboarding copy localized or retired with the flow |

---

## 8. Data and identity migration strategy (no auto-deletion)

**Facts:** live new-schema tables exist; anon-visible rows are empty; true row counts under RLS are **unknown until the operator runs Appendix B queries** [Hypothèse: empty, since no code path ever wrote to the hosted DB before the migration — but the legacy tables sat applied awaiting use, so counts must be proven, not assumed]. Local `seed.sql` demo identities (fixed UUIDs) exist only where a developer ran reset/seed locally.

**Strategy [Recommandation]:**
1. **Backup first** (P0): Supabase backup/PITR point-in-time + `pg_dump` artifact before any further push; record migration list output.
2. **Inventory as postgres/service-role** (Appendix B): per-table counts for legacy-replaced and new tables; if any production-schema table already holds rows (e.g. an operator-created org during testing), those rows are **preserved** — the schema is already the target shape, identities link forward.
3. **Demo actors:** seed/demo members stay quarantined to local/dev projects. If a demo org exists in a shared project, mark it (rename prefix `DEMO —`) and exclude from personal-workspace listings by an `is_demo` flag decision in P3 — **never cascade-delete memberships/orders to clean up**.
4. **Linking (P1):** on first verified session, link by `auth_user_id`, else by verified-email unique match, else create member. Existing memberships/orders/cash rows keep pointing at the same `app_members.id` — history survives identity upgrade untouched. Conflicting same-email duplicates (possible: partial unique index prevents new ones) must be resolved manually by an owner, surfaced in P3 admin UI.
5. **Rollback:** migrations are additive + guard-railed; rollback = redeploy previous app build (API remains backward-compatible with pre-auth demo mode only while `actorId` trust is still accepted — after P1 lands, rollback requires the P1 inverse, so P1 ships behind go/no-go review, §13).

---

## 9. Offline and synchronization strategy (target)

Preserve: outbox op semantics, `client_operations` dedup, RPC atomicity, snapshot-merge-on-ack, honest queued UI. Change around identity and scope:

- **Per-principal stores:** cache/outbox keys namespaced by `member_id + organization_id` (today device-global); on sign-out: flush-if-online, else explicit founder-approved choice (keep encrypted-at-rest per-user queue vs discard-with-warning modal) — silent cross-account bleed must be impossible.
- **Session-aware flush:** ops carry session actor server-side; queued ops from a previous principal never replay under a new one (owner mismatch ⇒ park + surface, don't silently drop money ops).
- **Realtime (P6):** subscribe per org/event via Supabase Realtime (publication already includes commerce tables) with RLS; polling remains as fallback/visibility refresh; bartender queue latency target <2s online.
- **Service worker:** scope workspace precache to `/app` shell assets; public pages network-first with short-lived cache and **no** `/` workspace fallback for unknown routes; replace forced `skipWaiting` takeover with update prompt (except during active POS service, where prompt defers); versioned cache names (already `averon-pwa-v3` pattern). Cold-offline chunk availability (`/_next/` bypass) must be re-tested on device (currently unverified).
- **Conflicts:** unchanged server-wins-by-RPC semantics (stock conditional decrement, prep claim, delta adjustments); offline-created orders keep `offline_created` provenance + clientOpId exactly-once.

---

## 10. UI and interaction standards for the new surface

Grounded in the founder-requested design-engineering principles; applies to public site, auth pages and workspace adaptations. Frequency decides motion: keyboard-initiated and 100+/day actions get **no** animation; occasional surfaces (modals, drawers, toasts, route changes) animate briefly.

| Standard | Rule for Averon |
|---|---|
| Duration budget | UI transitions ≤300ms (press feedback 100–160ms, popovers/menus 150–250ms); marketing may exceed only for explanation, never for controls |
| Easing | Custom ease-out curves for enter/exit (never ease-in on UI); ease-in-out only for on-screen movement; linear only for progress |
| Entrances | Never scale from 0 — start ≥0.95 + opacity; popovers scale from trigger origin, modals stay centered |
| Press feedback | `scale(0.97)` on `:active` for buttons/cards (respect existing 44px targets) |
| Interruptibility | CSS transitions over keyframes for state toggles/toasts; stagger 30–80ms if used, never block input |
| Performance | Animate `transform`/`opacity` only; avoid CSS-var-driven layout animation; prefer CSS/WAAPI under load over JS rAF loops |
| Motion sensitivity | `prefers-reduced-motion`: remove movement, keep opacity/color cues (existing Motion usage must honor it in new public pages too) |
| Touch | Hover effects gated `@media (hover:hover) and (pointer:fine)`; bartender/gloved-hand surfaces keep large targets + one-thumb confirms |
| Forms (auth) | Native semantics first: real `<label>`s, `autocomplete` tokens (email/current-password/new-password), errors programmatically associated (`aria-describedby`) and announced (`aria-live`), focus moved to first error, no placeholder-only labels — platform-standard form accessibility |
| Dialogs/menus | Native focus containment/return, Escape dismissal, labelledby titles; popovers origin-aware per above |
| Public i18n | Server-negotiated locale (cookie/`Accept-Language`), localized metadata/OG, `lang` rendered correctly per visitor (today hardcoded `en`) |

Existing workspace motion should be audited against this table during P2/P5 (several `motion` usages predate the standard); the audit makes no claim they already comply.

---

## 11. Phased implementation (dependencies are hard gates)

| Phase | Scope | Depends on | Exit gate |
|---|---|---|---|
| **P0 Baseline & securing prep** | Freeze this audit; commit strategy for the working tree; backup live DB; run Appendix B verification (migration list, counts, hosted Auth settings, Vercel env names incl. secret-key presence); decide interim `/api/state` + OM-callback containment (disable/gate/env kill-switch) **before any new deploy**; drop-`todos` migration decision | — | Backup artifact + verification outputs recorded; go/no-go for further schema pushes |
| **P1 Authentication core** | Supabase Auth config (confirmations, password policy, Resend SMTP, redirects); middleware session; session-derived actor in `/api/state`/`/api/ops`/`/api/uploads`; `auth_user_id` linking (trigger/RPC); remove body-`actorId` trust + owner-fallback snapshot role; revoke helper EXECUTE; fix `getServiceClient` fallback | P0 | Anonymous calls to data APIs ⇒ 401 (tested); role checks use session member only |
| **P2 Public website + auth pages** | `(public)` marketing pages (localized, static), `/login` `/signup` `/forgot` `/reset`, Resend templates, §10 standards | P1 | Anonymous visitor cannot reach any workspace data (network-level test); Lighthouse/a11y checks on auth forms |
| **P3 Personal workspace** | `/app` owned/joined sections, create-org (authenticated bootstrap), org switcher on memberships, ownership transfer RPC+UI, member admin basics | P1 (P2 for links) | Two-user isolation test: each sees only own memberships; transfer audited |
| **P4 Invitations** | `invitations` schema+RLS, Resend invite mail, `/join` accept, expiry/revoke/resend UI roles | P1, P3 | Expired/revoked/foreign token ⇒ rejected; accepted invite creates memberships only |
| **P5 URL workspace** | `/app/[orgId]/events/[eventId]` context, deep links, shell adaptation, onboarding-flow retirement/replacement | P1, P3 | Refresh/back/share-link land in correct org/event; tabs preserved |
| **P6 Security & sync hardening** | RLS insert tightening (§5.3), per-user outbox + logout semantics, SW scope split + update prompt, Realtime subscriptions (polling fallback), Storage bucket policies for uploads, OM signature verification | P1–P5 | Cross-tenant RLS suite green; offline scenarios §13 pass; OM callback forgery rejected |
| **P7 Production validation** | Isolation matrix (role×org×event), auth e2e, offline/reconnect game-day on 2+ devices, backup-restore drill, rollback rehearsal | P0–P6 | §13 checklist fully green; founder sign-off |

Realtime is deliberately **after** auth+RLS (P6): subscriptions without session-scoped RLS would broadcast tenant data. Invitations depend on Resend domain verification (P2 setup) more than on code.

---

## 12. Risk register

| # | Risk | L×I | Mitigation (phase) |
|---|---|---|---|
| R1 | Working tree (the real baseline) lost/uncommitted through later work | M×H | P0: commit checkpoint on a branch before any P1 work |
| R2 | Public/anonymous data exposure via `/api/state` if current tree deploys as-is | H×C | P0 containment decision; P1 session boundary (§5.2) |
| R3 | Service-role key treated as identity shortcut under deadline pressure | M×C | §5.1 rule in code review + CI grep gate on `getServiceClient` call sites (P6) |
| R4 | RPC `p_actor_id` forgery by self-registered users via direct PostgREST once signup opens | H×H | P1: session assert in RPCs or route-only EXECUTE; revoke helpers (§5.1) |
| R5 | Legacy/live row counts unknown (deny-all tables hide rows from anon) | M×H | P0: Appendix B operator counts **before** any push; migration guard already aborts on nonempty legacy |
| R6 | `todos` drop or future pushes without backup | L×M | P0 backup artifact; migration list recorded |
| R7 | Demo seed/fallback activates for authenticated prod users | M×H | P1: fallback only when literally unauthenticated dev/demo mode; prod env flag off (P2) |
| R8 | SW precache serves workspace shell to public/offline visitors or blocks updates | M×M | P6 SW scope split + update prompt (§9) |
| R9 | Resend domain unverified ⇒ auth/invite mail silently undelivered | M×H | P2 exit gate: test mail to real inbox + bounce handling |
| R10 | Multiple-owner ambiguity blocks clean transfer semantics | M×M | P3 decision (§4.3): constrain or grandfather-with-audit, explicitly |
| R11 | Polling snapshot cost/latency at multi-tenant scale | M×M | P6 Realtime + scoped delta queries review |
| R12 | `eslint-config-next` 16.x on Next 15 (known skew workaround) breaks on upgrade | L×M | Revisit at Next 16 upgrade (already tracked residual) |

---

## 13. Production-readiness checklist (validation gates)

- [ ] P0: backup artifact exists; Appendix B outputs recorded (migration list, per-table counts, hosted Auth + Vercel env verification); interim containment for `/api/state` + OM callback decided and, if code deploys, implemented.
- [ ] P1: anonymous ⇒ 401 on `/api/state|ops|uploads`; tampered `actorId` in body ignored/rejected; session of member A cannot read/write org B (automated isolation suite); `bootstrapOrganization` requires session.
- [ ] P2: public pages render with zero data-API calls (network assert); signup→confirm (Resend)→login→reset flows pass on a real inbox; forms pass §10 accessibility checks.
- [ ] P3: owned/joined lists correct for a user in 3+ orgs; create-org grants creator owner only; transfer ownership moves exactly one owner + audit row.
- [ ] P4: invite accept/expiry/revoke/single-use enforced; wrong-email account cannot accept.
- [ ] P5: deep links survive refresh; org/event URL tampering ⇒ 403/404, no data.
- [ ] P6: cross-tenant RLS suite (run as `authenticated` per role) green; OM forged callback rejected, valid signature accepted; offline: order queued → reconnect → exactly-once on second device; logout with pending outbox behaves per §9 decision; SW update flow on device.
- [ ] P7: backup **restore drill** timed; rollback rehearsal; two-phone game-day (Wi-Fi kill mid-service) signed off; `npm audit` clean; error reporting live.

---

## Appendix A — Evidence and method

- Code evidence: full reads/greps of `app/`, `components/`, `lib/` (store, server, offline-sync, i18n, rbac, seed), `public/sw.js`, `supabase/` (migrations, config, seed), `package.json`, `.env.example`, `.gitignore`. Working tree inspected on disk (HEAD `fafd75d` ≠ baseline).
- Live evidence: publishable-key probes (this audit, 2026-12-31): `organizations` 200 `[]`, `events` 200 `[]`, `app_members` 200 `[]`, `bars`/`products`/`orders` 200 `[]`, `user_profiles` 404 `PGRST205`, `todos` 200 with 1 seed row. Interpretation limits: existence is proven; **row counts are not** (RLS deny-all/anon invisibility) — see Appendix B. No live writes were performed.
- Prior-session verified results carried as history (not re-executed in this audit): `tsc`/lint/build green, unit 9/9, DB assertions 11/11 on scratch PG19, guardrails PASS, prod smoke headers + 503-pre-migration behavior.
- Modern Web Guidance: `npx modern-web-guidance` searches issued 2026-12-31 produced no output in this environment (timed out, process terminated); no retrieved-guide claims are made in §10. Re-run searches at P2 implementation start.
- Not verified (needs operator/device): hosted Supabase Auth settings, true live row counts, Vercel `SUPABASE_SECRET_KEY` presence, Resend domain status, physical-device SW/offline behavior, bartender field usability.

## Appendix B — Operator read-only verification (run before P0 ends)

```bash
npx supabase login
npx supabase link --project-ref <ref>
npx supabase migration list --linked        # proves which migrations are applied (expect: 20261231120000 yes, 20261231120100 ?)
npx supabase db diff --linked               # schema drift vs local migrations (review, do not auto-push)
```

```sql
-- Row counts as postgres/service-role (true counts, bypasses anon invisibility):
select 'organizations' t, count(*) from public.organizations
union all select 'events', count(*) from public.events
union all select 'app_members', count(*) from public.app_members
union all select 'orders', count(*) from public.orders
union all select 'todos', count(*) from public.todos;   -- (guard if absent)

-- RLS inventory:
select tablename, rowsecurity from pg_tables where schemaname = 'public' order by 1;
select tablename, policyname, cmd, roles from pg_policies
 where schemaname = 'public' order by 1, 2;
```

Dashboard checks: Auth settings (confirmations, password policy, SMTP, redirect URLs), Storage buckets (expect none yet), Database backups/PITR status, Vercel env var **names** per environment (expect `SUPABASE_SECRET_KEY` added in P0/P1 — names only, never values in tickets).

## Appendix C — Environment inventory (names only)

From `.env.example` + code grep: required `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, server-only `SUPABASE_SECRET_KEY`; planned `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `RESEND_FROM_NAME`, `APP_URL`; future `ORANGE_MONEY_API_KEY/SECRET/WEBHOOK_SECRET` (confirm with provider); dev/CI `SUPABASE_ACCESS_TOKEN`, `PG_BIN_DIR`, `KEEP_AVERON_PG`, `AVERON_TEST_TMP`. Resend/APP_URL/OM vars are currently **unread by code** (verified) — they become required only when P2/P4/P6 wire them.

*End of audit. No implementation begins until this document is reviewed and approved (founder gate after P0).*
