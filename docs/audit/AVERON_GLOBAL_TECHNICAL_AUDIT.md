# AVERON — Global Technical Audit

**Target:** `https://averon-rho-six.vercel.app`  
**Branch:** `main` (post-stabilization `b704603`)

## 1. Existing Architecture
- **Frontend:** Next.js 15 App Router (`app/app/page.tsx`, `app/app/onboarding/page.tsx`, `components/AveronApp.tsx`), client store (`lib/averon-store.tsx`) with IndexedDB/localStorage cache + outbox (`POST /api/ops`).
- **Backend:** Next.js API routes (`/api/state`, `/api/ops`, `/api/health`, `/api/uploads`, `/api/payments/om/callback`) using `getServiceClient()` (`SUPABASE_SERVICE_ROLE_KEY`).
- **Database:** Supabase Postgres with RLS, `app_members`, `organizations`, `organization_memberships`, `events`, `event_memberships`, `bars`, `products`, `orders`, `payments`, `invitations`, and `create_organization_atomic` RPC.

## 2. Confirmed Bugs & Root Causes
1. **Unassigned users / `activeRole: 'staff'`:** `link_member_for_auth_user` creates `app_members` with `role = 'staff'`. When `organizations` is empty (`empty: true`), `snapshot.ts` previously returned `activeRole: 'staff'`. Fixed redirect in `AveronApp.tsx` (`b704603`), and `snapshot.ts` should not assign `staff` when `empty: true`.
2. **Invitation delivery uses Resend:** `lib/server/ops.ts` (`sendInvitationEmail`, `createInvitation`, `resendInvitation`) requires `RESEND_API_KEY` and posts to `https://api.resend.com/emails`. Must be replaced with `db.auth.admin.inviteUserByEmail()`.
3. **Duplicate organizations/events in selectors:** `snapshot.ts` must deduplicate `organizations` and `events` by `id` at the query/mapping level.
4. **Onboarding error opacity:** `app/app/onboarding/page.tsx` shows a generic `window.alert` on `bootstrapOrganization` failure instead of surfacing the actual server error message.

## 3. Implementation Plan
- **Phase 2:** Ensure `snapshot.ts` never returns `activeRole: 'staff'` for unassigned users (`empty: true`).
- **Phase 3:** Surface exact server error messages in `app/app/onboarding/page.tsx` and `lib/averon-store.tsx`.
- **Phase 4:** Replace Resend in `lib/server/ops.ts` with `db.auth.admin.inviteUserByEmail()` using the service-role client.
- **Phase 5:** Deduplicate `organizations` and `events` by `id` in `lib/server/snapshot.ts`.
- **Phase 6:** Run full verification gate (`tsc`, `lint`, `test:unit`, `test:shell`, `test:i18n`, `test:db`, `build`) and push to `origin/main`.
