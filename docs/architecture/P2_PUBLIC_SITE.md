# Averon — P2 Public Website (implementation record)

| Field | Value |
|---|---|
| Date | 2027-01-01 |
| Scope | Public pages at `/`, `/features`, `/pricing`; workspace moved to `/app` behind session middleware; auth pages polished onto the i18n dictionary; Google (Gmail) sign-in/up button. No P3/P5 work (personal workspace sections / deep org-event URLs) beyond the `/app` move. |
| Verified | tsc ✅ lint ✅ build ✅ unit 9/9 ✅ guardrails shell+i18n ✅ `npm audit` 0 ✅ smoke matrix below |

## Routes after P2

| Route | Access | Notes |
|---|---|---|
| `/` | Public | Homepage (server component): hero + illustrative dashboard preview (existing chart components, sample data), role cards, offline/security/multi-org pitches, pricing teaser, CTA |
| `/features` | Public | Six feature cards from `COPY.public.featureItems` |
| `/pricing` | Public | Free / Business preview tiers — **no invented prices** (amounts are a founder decision) |
| `/login`, `/signup`, `/forgot-password`, `/reset-password` | Public | Rewritten onto `COPY.auth` (EN/FR); login honors a validated `?next=` (default `/app`) and shows the confirmation banner after email confirm |
| `/app` | **Session required** | The existing workspace (`AveronApp`) moved unchanged from `/`; middleware redirects anonymous visitors to `/login?next=/app` (307, smoke-verified) |
| `/api/state`, `/api/ops`, `/api/uploads` | Session (verified in P1) | Unchanged by P2 |
| `/api/health` | Public | Unchanged |

PWA manifest `start_url` now `/app` (installed app opens the workspace; scope stays `/`).

## i18n

- New `public` and `auth` namespaces in `lib/i18n.ts` (EN+FR, parity enforced by the `Copy` type).
- Server negotiation for public pages (`lib/i18n-server.ts`): `averon_locale` cookie → `Accept-Language` → EN. `persistLocale()` now also writes the cookie, so public toggle, auth pages and workspace stay in sync. Root layout renders `<html lang>` from the cookie.
- Public header language toggle (EN/FR, 44px targets) switches instantly via cookie + refresh. Smoke-verified: cookie `fr` serves the French hero.

## Google (Gmail) sign-in

- **Code shipped:** `GoogleSignInButton` on `/login` and `/signup` → `signInWithOAuth({ provider: 'google', redirectTo: '<origin>/app' })`. Identity then flows through the exact P1 path (session → `link_member_for_auth_user`, Google `full_name` metadata becomes the member name).
- **Operator config still required (Dashboard, ~5 min):**
  1. Google Cloud Console → create OAuth 2.0 Web client; Authorized redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback`.
  2. Supabase Dashboard → Authentication → Providers → Google: enable, paste Client ID + Client Secret.
  3. Authentication → URL Configuration: Site URL = production origin; redirect allowlist += `https://<prod-domain>/login?confirmed=1`, `https://<prod-domain>/reset-password`, `http://localhost:3000/login?confirmed=1`, `http://localhost:3000/reset-password`, `http://localhost:3000/app`.
- Until the provider is enabled, the button surfaces Supabase's provider error in the page's alert region (no silent failure).

## Email (Resend)

App code does not send mail directly: confirmation/reset mails are sent by Supabase Auth. Configure **Resend as Supabase SMTP** (Dashboard → Authentication → SMTP: host `smtp.resend.com`, port `465`, username `resend`, password = Resend API key, sender from your verified domain). The `RESEND_*` app-env vars remain for future app-sent mail (P4 invite emails). Supabase's built-in mailer works for small-scale testing until SMTP is set.

## Smoke verification (prod server, `ALLOW_DEMO_ACTOR=false`)

| Request | Result |
|---|---|
| `GET /` `GET /features` `GET /pricing` | 200 — hero/sample/Wave content present |
| `GET /` with `averon_locale=fr` cookie | 200 — French hero served |
| `GET /login` | 200 — "Continue with Google" present |
| `GET /app` (anonymous) | **307 → `/login?next=/app`** |
| `GET /api/state`, `POST /api/ops` (anonymous) | **401** |

## Residuals carried forward

- **P3:** personal workspace with owned/joined sections at `/app` (data + labels already support it).
- **P5:** deep URLs `/app/[orgId]/events/[eventId]` (org/event context currently in-state under `/app`).
- **P6:** service-worker scope split (precache currently still lists `/`; offline fallback for unknown routes returns the homepage — revisit with the workspace moved), Realtime subscriptions.
- Pricing amounts, legal pages, and Lighthouse run: founder/product decisions, not invented here.
