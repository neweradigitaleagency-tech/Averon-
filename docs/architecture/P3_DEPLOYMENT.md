# Averon — P3 Production Deployment Record

| Field | Value |
|---|---|
| Date | 2027-01-01 |
| Deployed commit | `e9a2961` (checkpoint branch, direct `vercel deploy --prod`) |
| Deployment ID | `dpl_FZdvNsf4JePB5My9cMCxEEnk48d9` |
| Production URL | https://averon-rho-six.vercel.app |
| Pre-deploy migration gate | Verified live before deploy: `invitations` table + `accept_invitation`, `transfer_ownership`, `link_member_for_auth_user` RPCs present (OpenAPI probe with secret key); `organizations.owner_member_id` column present. Migrations `20270101150000` + `20270101160000` had been pushed by the operator. |

## Smoke results (production, anonymous — plain curl, no bypass)

| Request | Result |
|---|---|
| `GET /` | 200 — public homepage (hero verified in body) |
| `GET /features`, `/pricing` | 200 |
| `GET /login` | 200 — Google button present |
| `GET /app` | **307 → `/login?next=/app`** |
| `GET /api/state` | **401** `unauthorized: verified session required` |
| FR hero via `averon_locale=fr` cookie | Verified locally pre-deploy (same build) |

Authenticated flows (signup → confirmation → onboarding bootstrap → POS) were **not** exercised against production in this pass: they require real accounts and the hosted Auth settings below. Local equivalents are covered by DB assertions (14 scenarios) and smoke tests.

## Operator items remaining (Dashboard-side, not code)

1. **Vercel flag values** — `ALLOW_OPEN_BOOTSTRAP` / `ALLOW_UPLOADS` names exist; confirm values are `false`. `ALLOW_DEMO_ACTOR` absent ✔ (verified). `OM_CALLBACK_ENABLED` absent = disabled ✔.
2. **Hosted Auth settings** — email confirmations ON, password policy, Site URL + redirect allowlist (prod + localhost, incl. `/login?confirmed=1`, `/reset-password`, `/app`).
3. **Resend SMTP** for Supabase Auth mail (confirmation/reset) — verify sending domain in Resend, then set SMTP in Dashboard → Auth → SMTP. Until then Supabase's built-in mailer applies (rate-limited).
4. **Google provider** — Google Cloud OAuth client with redirect URI `https://<project-ref>.supabase.co/auth/v1/callback`, then enable Google in Dashboard → Auth → Providers with the client id/secret. The in-app Google button is already shipped.
5. **Deployment Protection bypass secret** — `vercel curl` created an automation bypass secret on the project during verification; revoke it in Dashboard → Deployment Protection → Protection Bypass if not wanted (it is not needed for normal operation).
6. **Manual acceptance pass** (founder): create owner account → confirm → onboard org → invite second account → accept via `/join` → verify role isolation on two devices, incl. offline queue → reconnect.

## Rollback

Previous production deployment (2026-12-30 build) remains available in Vercel → Deployments → Promote/rollback. Code rollback point: `5d1dea7` baseline, `e9a2961` current. Database: migrations to date are additive/hardening only; rolling back code without DB changes is supported by the P0 containment gates (APIs fail closed if envs are removed).

## Redeploy — OAuth callback fix (2027-01-01, commit `7c11f15`)

- Deployment `dpl_2dMxcTxFa3k84VKz5SGobLdJn1D3`, aliased to https://averon-rho-six.vercel.app.
- Pre-deploy gate: live probe confirmed `invitations` table + `accept_invitation`/`transfer_ownership`/`link_member_for_auth_user` RPCs present (operator had pushed isolation + invitations migrations).
- Anonymous production smoke: `/`, `/features`, `/pricing`, `/login` → 200 (hero + Google button present); `/app` → 307 `/login?next=/app`; `/api/state` → 401; `/auth/callback?code=fake` → 307 `/login?error=auth_callback_failed`.
- Regression record: `AUTH_REGRESSION_AUDIT.md`. Gmail end-to-end additionally requires the Google provider enabled in the hosted Supabase Dashboard (operator step).
