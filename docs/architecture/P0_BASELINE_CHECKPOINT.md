# Averon — P0 Baseline & Securing Checkpoint

| Field | Value |
|---|---|
| Date | 2027-01-01 |
| Phase | P0 of `PUBLIC_PLATFORM_AUDIT.md` §11 (baseline, securing prep, live verification, safe checkpoint) |
| Baseline commit | `5d1dea7` on branch `checkpoint/public-platform-baseline-2026-12-31` — the full 2026-12-31 working tree (backend implementation except auth) preserved in git. `components/text 1` (task brief) intentionally left untracked, as found. |
| This commit | The commit containing this file (P0 containment + this checkpoint record). Local only — nothing pushed. |
| Scope guardrails | No authentication work (P1), no public pages (P2), no schema changes, no live DB writes, no deployments. Existing functionality preserved; every change below is default-off containment. |

## 1. Checkpoint

- Branch `checkpoint/public-platform-baseline-2026-12-31` created from the dirty working tree and committed (`5d1dea7`, 52 files) before any P0 code change — the verified-good baseline (tsc/lint/build/unit/DB/guardrails green at checkpoint time) can be restored with `git checkout 5d1dea7`.
- Working tree after P0 commit: clean except the pre-existing untracked brief `components/text 1`.

## 2. Live database verification (read-only probes, 2027-01-01)

Publishable-key existence probes (supabase-js; row visibility ≠ row counts under RLS):

| Check | Result |
|---|---|
| New production tables (`organizations`, `app_members`, `organization_memberships`, `events`, `bars`, `event_memberships`, `products`, `orders`, `order_items`, `payments`, `stock_movements`, `cash_register_sessions`, `audit_logs`, `client_operations`) | **All exist (HTTP 200)** — migration `20261231120000` has been applied (by the operator, outside this audit; exact command/time unrecorded) |
| Legacy tables (`user_profiles`, `event_manager_delegations`) | **Gone (404 PGRST205)** — reconciliation ran; legacy tables were necessarily empty (guard aborts otherwise) |
| `public.todos` | **Still exists with its seed row** — migration `20261231120100_drop_todos_test.sql` **not yet applied** |
| Anonymous row visibility | Empty everywhere probed — **not** a count proof (RLS deny-all/anon invisibility). True counts require operator queries (audit Appendix B) |
| Vercel production deployment | Still the **2026-12-30** build (pre-backend code: static demo + `/api/health` only — no data APIs exist in the deployed bundle, so the live site is not exposed to §5 findings of the audit) |
| Vercel env names (Production) | Only `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. **`SUPABASE_SECRET_KEY` is absent** — must be added by the operator before deploying the checkpoint branch (new code now fails closed without it, §3) |

**Operator actions still required (assistant cannot perform — no Supabase login / secret key in this environment):** backup/PITR point → `supabase migration list --linked` → per-table true counts (audit Appendix B) → apply the `todos` drop migration → verify hosted Auth settings → set `SUPABASE_SECRET_KEY` (+ explicit `false` containment flags) in Vercel.

## 3. Containment changes (P0 code)

All gates default **off**; local dev opts in via gitignored `.env.local` (`ALLOW_OPEN_BOOTSTRAP=true`, `ALLOW_UPLOADS=true` appended for local demo flow only).

| Endpoint / path | Change | Default |
|---|---|---|
| `POST /api/payments/om/callback` | Refuses with 503 before any DB access unless `OM_CALLBACK_ENABLED=true`. Provider signature verification does not exist yet; cashier-confirmed references via `/api/ops` remain the path. | **Disabled** |
| `bootstrapOrganization` op (`lib/server/ops.ts`) | Throws 403 unless `ALLOW_OPEN_BOOTSTRAP=true` | **Disabled** |
| `POST /api/uploads` | 503 unless `ALLOW_UPLOADS=true` (catalog client already falls back to local data URLs) | **Disabled** |
| `getServiceClient()` (`lib/supabase/service.ts`) | In production, missing `SUPABASE_SECRET_KEY` now **throws** instead of silently falling back to the publishable key | Fail-closed |

`/api/state` and `/api/ops` actor trust are **not** part-fixed here — that boundary is P1 by design (session-derived actor). Until P1, the containment posture is: (a) production still runs the pre-backend build; (b) the checkpoint branch must not be deployed until `SUPABASE_SECRET_KEY` is set **and** the founder accepts the interim demo-trust risk or P1 lands; (c) the three highest-forgery endpoints above stay off even then.

## 4. Verification evidence (2027-01-01)

| Check | Result |
|---|---|
| `npx tsc --noEmit` / `npm run lint` | ✅ / ✅ |
| `npm run test:unit` | ✅ 9/9 |
| `npm run test:shell` / `test:i18n` | ✅ / ✅ |
| `node scripts/test-db.mjs` (scratch PostgreSQL 19, 11 assertions incl. legacy-reconciliation stub) | ✅ |
| `npm run build` (lint enforced in build) | ✅ routes `/`, `/api/health|state|ops|uploads`, `/api/payments/om/callback` |
| `npm audit` | ✅ 0 vulnerabilities |
| Smoke (prod server, gates off, no secret key) | `/api/state` + `/api/ops` → 503 fail-closed (`SUPABASE_SECRET_KEY is required in production…` in server log) |
| Smoke (smoke-only publishable key in `SUPABASE_SECRET_KEY`, gates off) | `GET /api/state` → 200 `ready:true, empty:true` (migrated live DB, 0 orgs visible); `bootstrapOrganization` → per-op **403 disabled**; OM callback → **503 disabled**; uploads → **503 disabled** |

## 5. ADR-001 — Ownership model (PROPOSED, founder to approve at P3 gate; no schema change in P0)

**Problem:** today "owner" = a `role='owner'` row in `organization_memberships` (and/or `event_memberships`); multiple owners per org are representable; `organizations` has no owner column; legacy blueprint had an unkeyed `owner_user_id`.

**Decision proposed:**
- `organizations.owner_member_id` (FK → `app_members`, added by a P3 migration) is the single source of truth for ownership; membership `role='owner'` is kept as its synchronized mirror for existing policy compatibility.
- Invariants enforced by RPCs only (`create_organization`, `transfer_ownership`): exactly one owner per org at all times; invite-accept and role-change ops can never mint an owner; transfer = current owner → target member (must already be a member), atomic swap + audit row, previous owner becomes `manager`.
- Grandfathering: if an org holds >1 owner memberships when P3 lands, the **oldest** membership becomes `owner_member_id`, others are demoted to `manager` with an audit entry and an in-app notice — rows are updated, never deleted.
- Owned-vs-joined UI derivation (P3): Owned ⇔ `owner_member_id = session member`; Joined ⇔ member without ownership. Both lists always shown separately.

## 6. ADR-002 — Public UI/UX direction for P2 (PROPOSED detail, extends audit §10)

**Information architecture (Notion-inspired, no new design system):**
- Top nav (public): logo · Features · Pricing · Login · "Get started" (signup). Hero: one-line outcome headline, subline, dual CTA (Start free / Sign in), product visual (existing workspace screenshots/charts with sample data, clearly illustrative).
- Sections: outcomes by role (Owner/Manager/Cashier/Bartender/Staff cards reusing workspaces copy), POS/offline reliability strip, security/memberships strip, pricing placeholder section, FAQ, footer. All server-rendered, zero workspace data fetching, localized metadata.
- Auth pages: centered card on brand canvas — email/password with `autocomplete`, inline field errors (`aria-describedby` + `aria-live` summary), submit loading/disabled states, Resend-sent confirmation/reset screens, invite-accept page showing org name + role before confirm. No OTP/SSO demo mechanics carried over.
- Workspace shell changes are additive only (§7 reuse map): actor dropdown → session user menu (real sign-out), org switcher becomes owned/joined grouped switcher.

**Design tokens (reuse, do not fork):** Tailwind v4 theme already in `app/globals.css` — display font Plus Jakarta Sans, body DM Sans, accent emerald `#059669` (`--color-accent`), radius/control tokens, dark-mode `@custom-variant`. Public pages consume the same tokens; no parallel palette.

**Motion standards (instantiated from audit §10):** custom ease-out `cubic-bezier(0.23, 1, 0.32, 1)` for entrances/exits; durations 120–250ms for UI, ≤300ms hard budget; press feedback `scale(0.97)`; popovers origin-aware, modals centered; CSS transitions for toggles/toasts; `prefers-reduced-motion` removes movement (opacity/color retained); hover-only effects gated behind `(hover:hover) and (pointer:fine)`; 44px minimum touch targets retained everywhere; keyboard flows never animated.

**i18n for public surface:** new `public`/`auth` COPY namespaces (EN/FR parity via the existing typed `Record<Locale, Copy>`), server locale negotiation via cookie (`averon_locale` cookie written alongside localStorage) falling back to `Accept-Language`, localized `<title>`/description/OG tags and manifest names.

## 7. Operator checklist to close P0 (in order)

1. ☐ Supabase backup/PITR checkpoint (or `pg_dump`) — artifact recorded.
2. ☐ `supabase migration list --linked` output recorded (expect `20261231120000` applied, `20261231120100` pending).
3. ☐ True per-table row counts (audit Appendix B SQL) recorded; if any production table unexpectedly holds rows, stop and reconcile manually — no deletions.
4. ☐ Apply `20261231120100_drop_todos_test.sql` (`supabase db push`) — drops only the scaffold table.
5. ☐ Hosted Auth settings reviewed (confirmations, password policy, redirect URLs, SMTP) — values only in Dashboard, never in repo/chat.
6. ☐ Vercel: add `SUPABASE_SECRET_KEY` (server-only) and explicit `ALLOW_OPEN_BOOTSTRAP=false`, `ALLOW_UPLOADS=false`, `OM_CALLBACK_ENABLED=false` for Production/Preview.
7. ☐ Founder go/no-go: deploy checkpoint branch as-is (interim demo-trust on `/api/state|ops`, documented risk) **or** hold deployment until P1. Default recommendation: **hold** until P1 session gating, since the current 2026-12-30 production build exposes no data APIs.

## 8. Phase acceptance reminder

Every subsequent phase keeps existing functionality working behind its own gate (audit §13): P1 anonymous⇒401 + isolation suite; P2 public pages make zero data calls + real-inbox mail flows; P3 owned/joined + transfer audit; P4 invite lifecycle negatives; P5 URL tamper ⇒ 403; P6 cross-tenant RLS suite + offline exactly-once + forged OM callback rejected; P7 restore drill + two-phone game-day sign-off.

*P0 exit criteria met in-repo (checkpoint commit, containment, verification). Items in §7 remain operator-owned and unblocked-by-code.*
