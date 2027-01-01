# Averon — Auth Regression Audit (Google sign-in loop)

| Field | Value |
|---|---|
| Date | 2027-01-01 |
| Symptom reported | “When I login or create an account with Gmail, it logs […] and leaves me at the same page” — successful Google authentication returns the user to the login page instead of the workspace. |
| Status | **Root cause reproduced, fixed, and re-verified** (commit containing this file). |

## Reproduction (before fix, production build, `ALLOW_DEMO_ACTOR=false`)

| Request | Result | Interpretation |
|---|---|---|
| `GET /app?code=fake-google-code` | **307 → `/login?next=%2Fapp`** | The OAuth `code` parameter is stripped by the redirect — the credential is destroyed before any client code can exchange it |
| `GET /app` | 307 → `/login?next=/app` | Correct for plain anonymous navigation (control) |
| `GET /login?code=fake` | 200 | `/login` is not middleware-matched; exchange could have happened there |
| `GET /api/state` | 401 | Data API protection intact (control) |

## Root cause

Two changes composed into the regression; neither alone is sufficient:

1. **P2 added Google sign-in** (`components/auth/GoogleSignInButton.tsx`) with `redirectTo = <origin>/app`. Supabase Auth returns the browser to that URL with `?code=<pkce>`; the code must be exchanged by client JS on the landing page.
2. **P2 also moved the workspace to `/app` behind middleware** (`middleware.ts`): unauthenticated `/app` requests get a 307 to `/login?next=<pathname>` — reconstructing the target URL from the pathname only, discarding the query string. The OAuth code therefore never reaches the page that would exchange it, no session is created, and the user is stranded on `/login` after a *successful* Google sign-in.

Password login was unaffected throughout (the session cookie already exists before navigation), which matches the report exactly (Gmail-only failure).

## Secondary finding (from dev-server logs)

`GET /api/state?actorId=usr-owner&organizationId=org-averon-events&eventId=evt-afronation` → **400 in a loop**: seed-era non-UUID ids persisted in `localStorage` were forwarded by the client and rejected by route UUID validation in demo mode. Fixed by forwarding only UUID-shaped values from the client.

## Fix shipped

- **`app/auth/callback/route.ts`** (new): exchanges `code` (or `token_hash`+`type`) server-side via the SSR server client, then redirects to the validated `next` destination (`/app` default). Failures redirect to `/login?error=auth_callback_failed` (visible banner, no silent loop).
- **Google button** now redirects to `/auth/callback?next=/app`.
- **Middleware** passes through `/app?code=` / `?token_hash=` returns untouched (belt-and-suspenders for email links landing directly on `/app`).
- **Header cleanup** (same pass, founder request): demo actor/role switcher and both Setup Guide launchers removed from `AveronShell` (session identity + profile menu remain; onboarding still launches from Settings).
- **Client UUID guard** on snapshot params (secondary finding above).

## Verification (after fix, production build, demo off)

| Request | Result |
|---|---|
| `GET /app?code=fake` | **200** (pass-through; exchange proceeds client-side) |
| `GET /auth/callback?code=fake` | **307 → `/login?error=auth_callback_failed`** |
| `GET /app` | 307 → `/login?next=/app` (unchanged) |
| `GET /api/state` | 401 (unchanged) |
| `GET /login?error=auth_callback_failed` | 200 (banner renders client-side) |
| tsc / lint / unit 9 / shell / i18n / build / `npm audit` | ✅ all green, 0 vulnerabilities |
| DB assertions | ✅ 14/14 (unchanged schema paths) |

## Operator prerequisite for Gmail to work end-to-end

Code alone is not sufficient: the Google provider must be enabled in **Supabase Dashboard → Authentication → Providers → Google** (Client ID/Secret from Google Cloud), with authorized redirect URI `https://<project-ref>.supabase.co/auth/v1/callback` registered in Google Cloud Console. Until then, the callback route surfaces the provider error on `/login` instead of looping — distinguishable from this regression by that visible message.
