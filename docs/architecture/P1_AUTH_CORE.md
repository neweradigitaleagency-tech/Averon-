# Averon — P1 Authentication Core (implementation record)

| Field | Value |
|---|---|
| Date | 2027-01-01 |
| Founder decisions (2027-01-01) | Email confirmation **ON** · open signup **allowed** · ADR-001 ownership model **develop it** |
| Migration | `supabase/migrations/20270101140000_auth_identity_boundary.sql` — **must be pushed (`supabase db push`) before deploying the P1 commit** |
| Verified at record time | tsc ✅ lint ✅ build ✅ unit 9/9 ✅ guardrails ✅ DB assertions 13 scenarios ✅ `npm audit` 0 ✅ anonymous-API smoke 401 ✅ demo-mode smoke 200 ✅ |

## What shipped

**Identity boundary (the point of P1)**
- `lib/server/session.ts`: actor is derived from the verified Supabase session (`getUser()` server-side → `link_member_for_auth_user` RPC → `app_members` row). The body/query `actorId` is never trusted when a session exists, and is rejected entirely (401) when there is no session unless `ALLOW_DEMO_ACTOR=true` (local/trusted demo only, **off by default**, must stay unset/false in Vercel).
- `middleware.ts`: protects `/api/state`, `/api/ops`, `/api/uploads`, `/app/:path*` (matcher ready for P5); public paths and `/api/health` untouched; OM callback stays disabled by its own gate. Demo bypass mirrors `ALLOW_DEMO_ACTOR`.
- `/api/state`: session-scoped snapshot — a signed-in member only ever receives their own organizations (owned + joined); unknown/foreign org params fall back to their first scoped org, never another tenant's data. The anonymous owner-fallback view exists **only** in explicit demo mode.
- `/api/ops`: dispatch actor = session; dedup (`client_operations`) is actor-scoped in session mode (another actor's op id ⇒ 403 result, no replay leak).
- `/api/uploads`: session actor (or demo actor) required after the P0 gate.

**Ownership (ADR-001, developed per founder decision)**
- `organizations.owner_member_id` column (backfilled from oldest owner membership); `transfer_ownership` RPC (current owner only, atomic role swap + audit); `updateTeamMemberRole` demotes other owners when promoting and refuses to demote the current owner (409, must transfer first); `removeTeamMember` refuses to remove the owner. Snapshot exposes `ownerMemberId`; org switcher labels the owned org.
- RPC hardening: `averon_actor_role` asserts session-actor match when `auth.uid()` is present and **loses the global-role fallback** (both helpers); internal `averon_*` helpers revoked from `authenticated`; membership-insert policies tightened.

**Client**
- Browser session tracking in the store (`onAuthStateChange`), `signOut()` (clears the outgoing user's scoped offline stores, then `/login`), shell shows the session email + sign-out and hides the demo actor picker while signed in; actor switching is ignored under session.
- Offline cache/outbox are now **scoped per auth user** (`lib/offline-sync.ts` keys suffixed by scope) — no cross-account bleed on shared devices.
- Minimal functional auth pages: `/login`, `/signup` (confirmation flow), `/forgot-password`, `/reset-password` — intentionally plain; the public site and polished auth UX are P2 (ADR-002).

## Operator steps still required (Dashboard, cannot be done from this repo)

1. `supabase db push` — apply `20270101140000` **before** deploying the P1 commit (orders RPCs won't exist otherwise and snapshot owner fields stay empty).
2. Hosted Auth settings (Dashboard → Authentication): enable email confirmations, password policy (min 12 recommended; signup page enforces 12 client-side), Site URL = production origin, redirect allowlist: `https://averon-rho-six.vercel.app/login?confirmed=1`, `.../reset-password`, `http://localhost:3000/login?confirmed=1`, `http://localhost:3000/reset-password`.
3. Resend as Supabase SMTP (Dashboard → Authentication → SMTP): host `smtp.resend.com`, port `465` (or 587), username `resend`, password = your Resend API key, sender from your verified domain. Until this is set, confirmation/reset mails come from Supabase's limited built-in mailer (testers only, strict rate limits).
4. Vercel: confirm `SUPABASE_SECRET_KEY` present (verified 2027-01-01), and `ALLOW_DEMO_ACTOR` **absent or `false`** in every environment — this is the one flag that must never be true outside trusted local dev.
5. Manual acceptance: sign up a test account → confirm via mail → land in empty workspace → complete onboarding (creates org as owner) → create a second account → verify isolation (each sees only own orgs) → sign out → confirm cache cleared.

## Known limits carried to later phases

- Workspace still lives at `/` (URL-based `/app/[orgId]/events/[eventId]` is P5); signed-out visitors still see the demo shell backed by seed data until P2/P5 route it behind auth — data APIs themselves are already session-gated.
- Public website/marketing pages: P2. Owned/joined personal workspace UI: P3 (data + labels already support it). Invitations: P4.
- `member_preferences`/direct PostgREST client access remains unused by the app; RLS column-level tightening continues in P6.
