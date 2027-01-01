# Averon — Current State Audit (Stabilization Phase 1)

Baseline: working tree at `fix/averon-production-stabilization` branch point
(production deployment `dpl_2dMxcTxFa3k84VKz5SGobLdJn1D3` running commit
`7c11f15`). Method: full code trace + live read-only probes done in the
preceding P0–P2 passes (evidence cited inline; prior detail in
`docs/audits/PRODUCTION_READINESS_AUDIT.md`, `docs/architecture/PUBLIC_PLATFORM_AUDIT.md`).

## Architecture as it actually is

- **Routes**: `/` public homepage, `/features`, `/pricing` (server components, cookie-negotiated EN/FR); `/login`, `/signup`, `/forgot-password`, `/reset-password`, `/join` (client auth pages); `/app` workspace (single page, in-state role tabs); `/auth/callback`; APIs `/api/state`, `/api/ops`, `/api/uploads`, `/api/payments/om/callback` (disabled), `/api/health`. Middleware gates `/app` + data APIs.
- **State**: one context store (`lib/averon-store.tsx`) — server snapshot is truth, optimistic local application, idempotent outbox (`client_operations` dedup), IndexedDB cache scoped per auth user, 20s polling + BroadcastChannel same-browser mirror. No server actions; no direct client→Supabase data queries.
- **Backend**: Postgres RPCs for all money/stock/cash/prep/closure mutations (atomic, re-priced, actor-asserted); service ops for CRUD with membership-derived roles. RLS enabled on all tables with authenticated policies (app path uses service-role with session-derived actor).
- **Auth**: Supabase Auth (email/password + Google OAuth button), provider must be enabled in Dashboard. Session user → `app_members` via `link_member_for_auth_user`. No first-of-role inference in session mode (actor is always the session member).
- **i18n**: typed `COPY` EN/FR; authenticated chrome fully covered, public/auth namespaces added in P2; onboarding flow still hardcoded English.

## What works (verified)

POS (4 manual rails, per-bar tickets, receipts), bar prep state machine with claim protection, cash sessions with dual-control movements and derived variance, stock ledger + delta adjustments + rupture lifecycle, refunds as reversing entries, event lifecycle with closure checklist/snapshot, tasks/issues/spaces/comms, invitations (hashed tokens, Resend email, revoke/expire), offline outbox with exactly-once replay, EN/FR switching, PWA shell + install, production deployment with anonymous smoke green.

## Incomplete (classification B)

1. **Onboarding is not a lifecycle**: the 11-step modal (`RoleOnboardingFlow`) still contains a demo OTP (`428910`, displayed in its own error), fake SSO buttons that skip verification, and local-only invite state. Completion is an `averon_onboarding_v1` **localStorage** record — not backend-persisted, not resumable across devices. Owner bootstrap creates org+event in ≥3 service inserts (not one atomic transaction). First-time owners land in the workspace with a banner, not a guided setup (org profile fields, event config, bars, team don't exist as a flow).
2. **Organization profile fields absent**: no type/country/contact/timezone columns or settings UI; org settings today = delegation toggles only.
3. **Payments lack `currency`** (FCFA implicit everywhere) — §8.3 of the brief requires it recorded.
4. **Settings gaps**: no security/session section (no sign-out-everywhere, no session info), no timezone preference, notification prefs exist but are partially decorative per role; employee settings are restricted by view but several shared components assume owner/manager context.
5. **Workspace navigation residue**: role home tabs exist (`DEFAULT_TAB_BY_ROLE`), but several tabs render shared views whose actions assume broader permissions; a few controls are toast-only or demo-gated (classified in the feature matrix).
6. **Realtime is polling**, not subscriptions (publication enabled in SQL, client uses 20s poll + focus/online triggers + BroadcastChannel). SW precache still lists `/` (now the homepage) with a workspace fallback — scope split pending (P6 of the public-platform plan).
7. **`members_update` RLS** allows column-level role changes by org owner/manager actors via direct PostgREST (app path is safe; direct-access hardening pending). `getServiceClient` fail-closed only in production.

## Demo / seeded surface (classification C — dev-only, must never reach prod sessions)

- `lib/seed-data.ts`: full demo universe (AfroNation org/events, 8 named members, fictional orders/stats). Reached only when backend is unreachable **and** no session exists, or in `ALLOW_DEMO_ACTOR` demo mode; preference defaults are also merged into empty snapshots server-side.
- `supabase/seed.sql`: fixed-UUID demo org/members for local resets.
- `Reset Mock Workspace` buttons: gated on `!backendReady` (hidden in server mode) — but the code path and copy remain in the bundle.
- Hardcoded OTP + fake SSO in onboarding (above). Simulated elements that remain **real**: Simulate Offline toggle (genuinely queues ops), public homepage sample metrics (labelled “Illustrative dashboard preview”).
- **« Mise all-in » button: not found anywhere in code** (repo-wide search: only the brief itself and the unrelated i18n “install instructions” string). No such control exists.

## Security risks (current)

- Session boundary is sound (verified smoke: anonymous APIs 401, `/app` 307); residual risks are the direct-PostgREST surfaces above, the disabled-by-default OM callback (intentionally off), and the demo actor path if `ALLOW_DEMO_ACTOR` were ever set in a deployed environment (single env var to audit per deploy).
- No error-monitoring (Sentry) wired; server errors go to Vercel logs only.

## Technical debt (selected)

- `lib/averon-store.tsx` remains a ~2k-line monolith (accepted; surgical changes only).
- Snapshot builder fetches org-wide collections then filters (event scoping in TS) — correct, not incremental.
- `eslint-config-next` 16.x on Next 15 (15.x config crashes on ESLint 9.39 via rushstack patch) — revisit at Next 16.
- Preview deployments share the production Supabase project (env vars identical per environment) — no staging isolation yet.

## Critical bugs

None known open after the OAuth callback fix (`7c11f15`): Google sign-in loop reproduced, fixed, and smoke-verified in production. The one functional gap that blocks the brief's acceptance criteria today is the onboarding lifecycle (item 1 above), followed by org profile settings and invitation *resend* (create/revoke exist; resend does not).
