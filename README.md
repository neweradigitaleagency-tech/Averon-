# Averon — Event & Team Productivity Dashboard PWA

**Averon** is a responsive, offline-first Progressive Web App (PWA) for tracking event productivity, Point-of-Sale transactions, bar preparation queues, cash register reconciliations, and cross-role operations across **Owner**, **Event Manager**, **Cashier**, **Bartender**, and **Staff** personas.

---

## Features & Role Architecture

Averon enforces clear separation of responsibilities across five operational roles. State lives in **Supabase Postgres** behind transactional RPCs (orders, payments ledger, stock movements, cash sessions — see `supabase/migrations/`); the browser keeps a snapshot cache plus an **offline outbox** of idempotent operations (`lib/offline-sync.ts`), and `BroadcastChannel` only mirrors updates between tabs of the same browser. **Authentication is deferred by product decision**: you still pick the acting team member in the shell, but the server re-derives that member's role from database memberships on every operation. Real sign-in (Supabase Auth) is the next step (P0-1 in `docs/audits/IMPLEMENTATION_STATUS.md`).

| Role | Primary Responsibilities | Strict Boundaries |
| :--- | :--- | :--- |
| **Owner** | Organization & event configuration, bar setup, team & role assignments, product catalog & pricing, global sales ledger, high-value stock approvals, final event closure (`Confirm Closure`), CSV export. | Full organizational visibility. |
| **Event Manager** | Live floor & team supervision, bar status monitoring, refund authorization, routine stock adjustment validation, operational incident logging, and proposing event closure (`Propose Closure`). | Cannot finalize event closure without Owner confirmation. |
| **Cashier** | Personal shift Dashboard (revenue, payment split, alerts), interactive POS (Cash, Orange Money, Wave and MTN Money — non-cash rails are buttons only: the cashier enters the reference they were shown and confirms; no provider integration yet, authorized discounts, receipt generation & auto-dispatch to bar — one ticket per bar), Transactions history, Cash Register (open float, dual-controlled cash in/out, theoretical vs. counted reconciliation & variance tracking), and immutable Cash History. | Cannot modify closed cash sessions or access global org finances; refunds require Manager/Owner authorization; catalog is read-only. |
| **Bartender** | Real-time 4-stage Bar Preparation Queue (`Incoming` → `Accepted` → `Preparing` → `Ready`) with live wait timers, bar inventory controls, out-of-stock (`Rupture`) reporting, stock adjustment proposals, and Prepared History. | Strictly isolated from selling prices, revenue figures, and financial analytics. |
| **Staff** | Ticket pickup verification (`#AV-...`), floor & restock runner task queue, and personal shift summary. | Limited to assigned floor tasks and pickup validation. |

---

## Offline Support & PWA Capabilities

- **Web App Manifest (`app/manifest.ts`)**: Configured for standalone installation with `192x192`, `512x512` (`any` & padded `maskable`), `180x180` Apple touch icon, and `icon.svg`.
- **Service Worker (`public/sw.js`)**: Caches application shell and static assets for offline launch.
- **IndexedDB cache + operation outbox (`lib/offline-sync.ts`, `lib/averon-store.tsx`)**: the last server snapshot is cached locally for instant/offline reading; every mutation is queued as an idempotent operation (client UUID) and flushed to `/api/ops` when online. The **Simulate Offline** toggle in the header exercises this path for real — queued work is never marked synced without a server acknowledgement.
- **Cross-Device + Cross-Tab Sync**: operations are executed server-side (Postgres RPCs), so a Cashier on one phone and a Bartender on another share the same orders/stock; clients refresh snapshots on reconnect/focus/poll and mirror same-browser tabs via `BroadcastChannel`. Until the Supabase migrations are applied (`/api/state` reports `ready:false`), the app honestly falls back to a local demo mode.

---

## Tech Stack

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript
- **Backend**: Supabase Postgres (`supabase/migrations/`) accessed only through Next API routes (`/api/state`, `/api/ops`) with a server-only secret key; money/stock mutations are transactional RPCs. Payment rails: Cash + Orange Money + Wave + MTN Money — non-cash payments are cashier-confirmed from the reference shown to the customer (the app never marks them paid by itself; no provider keys/callbacks until a provider is contracted).
- **Styling**: Tailwind CSS v4 with `@custom-variant dark` (Light & Dark themes)
- **Animations**: Motion (`motion/react`) with `prefers-reduced-motion` support
- **Icons**: Lucide React (`lucide-react`)
- **Typography**: `Plus Jakarta Sans`, `DM Sans`, and `JetBrains Mono` (tabular numerals)

---

## Setup Instructions

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Apply the database schema** (required once per Supabase project — see `supabase/README.md`):
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
   Set `SUPABASE_SECRET_KEY` (server-only) in `.env.local` / Vercel. For local demo data on a scratch database: `npm run test:db` proves the schema; `supabase/seed.sql` is local-dev seed data only.

3. **Run the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

4. **Build for production**:
   ```bash
   npm run build
   npm run start
   ```

5. **Lint + tests**:
   ```bash
   npm run lint
   npm run test:unit   # pure-logic unit tests (Node test runner)
   npm run test:db     # schema/RPC assertions on a scratch PostgreSQL
   npm run test:shell  # UI guardrails
   npm run test:i18n   # i18n guardrails
   ```

---

## Accessibility & Responsiveness

- Responsive layouts across **Desktop** (`1280px+` collapsible sidebar + bento grids), **Tablet** (`768px+`), and **Phone** (`375px+` thumb-zone bottom tab bar + slide-over navigation drawer).
- WCAG AA contrast across Light & Dark modes, keyboard-accessible dialogs (`Escape` support), visible focus rings (`:focus-visible`), `aria-live="polite"` notifications, and `tabular-nums` alignment across all financial and operational figures.
