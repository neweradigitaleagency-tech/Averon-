# Averon — Event & Team Productivity Dashboard PWA

**Averon** is a responsive, offline-first Progressive Web App (PWA) for tracking event productivity, Point-of-Sale transactions, bar preparation queues, cash register reconciliations, and cross-role operations across **Owner**, **Event Manager**, **Cashier**, **Bartender**, and **Staff** personas.

---

## Features & Role Architecture

Averon enforces clear separation of responsibilities across five operational roles, all synchronized in real time via a local reactive store, `IndexedDB` persistence, and `BroadcastChannel` cross-tab sync:

| Role | Primary Responsibilities | Strict Boundaries |
| :--- | :--- | :--- |
| **Owner** | Organization & event configuration, bar setup, team & role assignments, product catalog & pricing, global sales ledger, high-value stock approvals, final event closure (`Confirm Closure`), CSV export. | Full organizational visibility. |
| **Event Manager** | Live floor & team supervision, bar status monitoring, refund authorization, routine stock adjustment validation, operational incident logging, and proposing event closure (`Propose Closure`). | Cannot finalize event closure without Owner confirmation. |
| **Cashier** | Personal shift Dashboard (revenue, payment split, alerts), interactive POS (Cash, Orange Money, Card, authorized discounts, instant receipt generation & auto-dispatch to bar), Transactions history, Cash Register (open float, cash in/out, theoretical vs. counted reconciliation & variance tracking), and immutable Cash History. | Cannot modify closed cash sessions or access global org finances; refunds require Manager/Owner authorization. |
| **Bartender** | Real-time 4-stage Bar Preparation Queue (`Incoming` → `Accepted` → `Preparing` → `Ready`) with live wait timers, bar inventory controls, out-of-stock (`Rupture`) reporting, stock adjustment proposals, and Prepared History. | Strictly isolated from selling prices, revenue figures, and financial analytics. |
| **Staff** | Ticket pickup verification (`#AV-...`), floor & restock runner task queue, and personal shift summary. | Limited to assigned floor tasks and pickup validation. |

---

## Offline Support & PWA Capabilities

- **Web App Manifest (`app/manifest.ts`)**: Configured for standalone installation with `192x192`, `512x512` (`any` & padded `maskable`), `180x180` Apple touch icon, and `icon.svg`.
- **Service Worker (`public/sw.js`)**: Caches application shell and static assets for offline launch.
- **IndexedDB + Sync Queue (`lib/offline-sync.ts`, `lib/averon-store.tsx`)**: All POS sales, bar prep transitions, cash movements, and stock reports persist locally in IndexedDB (with `localStorage` fallback). When offline (or when testing via **Settings → Simulate Offline Mode** or the top bar **Live/Offline** toggle), mutations are queued and automatically synchronized when connectivity returns.
- **Cross-Tab Real-Time Sync**: Open Averon in two browser tabs (e.g., **Cashier** in Tab 1 and **Bartender** in Tab 2) — confirming a POS sale immediately dispatches the ticket to the Bartender queue and updates inventory.

---

## Tech Stack

- **Framework**: Next.js 15 (App Router) + React 19 + TypeScript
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

2. **Run the development server**:
   ```bash
   npm run dev
   ```
   Open [http://localhost:3000](http://localhost:3000) in your browser.

3. **Build for production**:
   ```bash
   npm run build
   npm run start
   ```

4. **Lint check**:
   ```bash
   npm run lint
   ```

---

## Accessibility & Responsiveness

- Responsive layouts across **Desktop** (`1280px+` collapsible sidebar + bento grids), **Tablet** (`768px+`), and **Phone** (`375px+` thumb-zone bottom tab bar + slide-over navigation drawer).
- WCAG AA contrast across Light & Dark modes, keyboard-accessible dialogs (`Escape` support), visible focus rings (`:focus-visible`), `aria-live="polite"` notifications, and `tabular-nums` alignment across all financial and operational figures.
