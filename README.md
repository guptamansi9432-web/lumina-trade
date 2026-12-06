# LuminaTrade — Next.js + Supabase

## Run it
1. Install Node.js 20 or newer.
2. Create a Supabase project. In **SQL Editor** run, in order: `supabase/migrations/001_schema.sql`, then `002_reports.sql`.
3. In Supabase, under **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` to Redirect URLs (needed for password reset).
4. Copy `.env.example` to `.env.local` and set your Supabase project URL and anon key. Adjust `NEXT_PUBLIC_CURRENCY` and `NEXT_PUBLIC_TZ` if needed.
5. Run `npm install`, then `npm run dev` and open `http://localhost:3000`.

The login and registration pages can be opened without Supabase credentials, but authentication and app data require a configured Supabase project and both migrations. Without credentials, protected pages redirect to login.

## Modules
Auth · Dashboard · Stock (CRUD, details, ledger, manual stock in/out/adjust) · Sales · Purchases · Customers · Suppliers · History ·
Expenses · Profile (+ business settings: tax, negative stock) · Reports (9 reports + Net Profit, PDF/Excel export).

## Architecture notes
- Money/stock logic is in Postgres functions (single transaction each): `create_sale`, `cancel_sale`, `create_purchase`, `cancel_purchase`,
  `adjust_stock`, `record_payment`. `stock_movements` is append-only (RLS blocks update/delete) so history is auditable.
- RLS scopes every row to `auth.uid()`. Duplicate submits are blocked by a per-form idempotency key.
- Sales/purchase "edit" is limited to customer/supplier + notes + extra payments; to change items, cancel and re-enter (keeps the ledger clean).
- Invoice PDF / report exports are generated in the browser (jsPDF, SheetJS).

## Known gaps
Partial returns (cancel covers full reversal), product images, multi-user teams (role column exists; enforcement is limited to price/settings).
