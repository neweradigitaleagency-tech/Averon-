# Averon — Supabase layout

`migrations/` is the single source of truth (timestamped, applied in order):

- `20261231120000_averon_production_schema.sql` — organizations, app members +
  organization/event memberships, events, bars, products, orders/order_items,
  append-only payments ledger, stock movements + adjustment requests, cash
  register sessions/movements, tasks/issues/conversations/spaces, notifications,
  audit logs, event closures; RLS policies; and the transactional RPCs
  (`create_order`, `confirm_payment`, `fail_payment`, `request_refund`,
  `authorize_refund`, `cancel_order`, `ticket_pickup`, `prep_transition`,
  `open_cash_session`, `record_cash_movement`, `close_cash_session`,
  `report_stock`, `review_stock_adjustment`, `activate_event`,
  `propose_closure`, `confirm_closure`). Cash + Orange Money only.
- `20261231120100_drop_todos_test.sql` — removes the scaffold test table.

The former `averon_ecosystem_rls.sql` / `staff_rls.sql` blueprints were deleted:
they conflicted with each other, were never wired into `migrations/`, left six
tables deny-all, and contained no commerce tables. See
`docs/audits/PRODUCTION_READINESS_AUDIT.md` §E.

`seed.sql` is **local-development demo data only** (fixed UUIDs, demo org/event).
Production databases start empty; the first organization is created in-app.

## Apply to the hosted project (operator step — needs Supabase login)

```bash
npx supabase login            # browser flow, once
npx supabase link --project-ref <ref>
npx supabase db push          # applies migrations/ in order
```

Then set the **server-only** `SUPABASE_SECRET_KEY` in Vercel (Production +
Preview) — the app's API routes use it; the browser only ever sees the
publishable key. Never expose the secret key as `NEXT_PUBLIC_*`.

## Test the schema without Supabase/Docker

```bash
node scripts/test-db.mjs      # scratch PostgreSQL 19 cluster + assertions
```

Requires PostgreSQL binaries (`PG_BIN_DIR` env var, or the default
`C:\Program Files\PostgreSQL\<version>\bin` on Windows).
