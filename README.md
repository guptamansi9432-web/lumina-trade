# Apna Mart — Next.js + Supabase

## Run it
1. Install Node.js 20 or newer.
2. Create a Supabase project. In **SQL Editor**, run all files in `supabase/migrations/` in numeric order. For an existing database, apply only pending migrations before deploying the app.
3. In Supabase, under **Authentication → URL Configuration**, add `http://localhost:3000/auth/callback` to Redirect URLs (needed for password reset).
4. Copy `.env.example` to `.env.local` and set your Supabase project URL and anon key. Adjust `NEXT_PUBLIC_CURRENCY` and `NEXT_PUBLIC_TZ` if needed.
5. Run `npm install`, then `npm run dev` and open `http://localhost:3000`.

The login and registration pages can be opened without Supabase credentials, but authentication and app data require a configured Supabase project and all migrations. Without credentials, protected pages redirect to login.

## Modules
Auth · Dashboard · Stock (CRUD, details, ledger, manual stock in/out/adjust) · Sales · Purchases · Customers · Suppliers · History ·
Expenses · Profile (+ business settings: tax, negative stock) · Reports (9 reports + Net Profit, PDF/Excel export).

## Architecture notes
- Money/stock logic is in Postgres functions (single transaction each): `create_sale`, `cancel_sale`, `create_purchase`, `cancel_purchase`,
  `adjust_stock`, `record_payment`. `stock_movements` is append-only (RLS blocks update/delete) so history is auditable.
- RLS scopes every row to `auth.uid()`. Duplicate submits are blocked by a per-form idempotency key.
- Editing a sale keeps the original purchase cost for each existing product, including zero costs. New products use current costs. To correct a missing or mistaken cost, first correct the product's purchase price, then select **Update purchase costs using current product prices** in Edit Sale. This refreshes all products on that invoice and logs old and new costs for changed products.
- Invoice PDF / report exports are generated in the browser (jsPDF, SheetJS).

## Access scope
Business records are scoped to the account. Inventory sharing is described below.

## Financial changes in migrations 016–019

Before upgrading a database at 015 or later, run [the read-only balance check](supabase/checks/balances.sql). Review any differences against original receipts and customer records. Applying the migrations does not repair old balances. Back up the database, apply pending migrations in order and deploy the matching app together. Older payment and advance forms lack the new request ID. Reload open forms after deployment.

- Editing a document reconciles the payment history to its saved paid amount, excluding advance usage. Reductions reverse the newest receipts first. Changing the method moves all retained receipts and the invoice's advance deposit to that method. The effective dates are preserved unless the document date is edited. Use **Record payment** to add a separate receipt dated today.
- If an old document differs from its payment ledger, verify the correct paid amount before saving any edit. Balance checks can block new payments until the discrepancy is resolved. Investigate inconsistent customer advances before attempting further transactions.
- The dashboard, profit statement and trend use sales before tax, less discounts, recorded returns, cost of goods sold and active expenses. Sales and purchase totals still include invoice tax. Month-to-date totals stop at the current local date.

## Verification

Run `npm ci`, `npm test`, `npm run typecheck` and `npm run build`. The SQL tests use an in-memory PostgreSQL instance with local substitutes for Supabase Auth and Storage. The runner applies the full migration chain and runs each SQL test under `supabase/tests/`. No live credentials are required. The tests exercise transaction logic and access policies in a single session. Use a staging Supabase project for browser and simultaneous-session testing.

## Catalog and business tools in migrations 020–025

Apply the pending SQL files in order before deploying the matching app. The middleware runs on Node.js. Use `npm run types` to regenerate the TypeScript row definitions from a fresh in-memory database.

- **Stock management** generates a barcode when one is missing, including on purchase entry and Excel import. Migration 025 fills missing codes for existing active products. Open **Stock → View**, choose the number of copies and select **Print labels**. Print Code 128 labels at 100% scale. Changing a barcode requires reprinting those labels. Images are converted in the browser to a JPEG thumbnail up to 240 pixels per side. Original images are not retained. Import a trusted XLSX workbook under 2 MB with at most 500 products on the first sheet. Format codes as text. Import creates products and opening movements together. It never updates existing SKUs.
- **New Sale** searches the catalog on the server. Use / to focus search. Press Enter on an exact SKU or barcode, use a keyboard scanner, or select **Scan barcode** and allow camera access over HTTPS or localhost. Show one label at a time. Move a label out of view for a second to scan another unit of the same product. Tap **Done** to stop the camera. Select a card for a partial name match. Ctrl+Enter or Cmd+Enter saves. The bell shows low and out-of-stock items while the app is open.
- **Sales and purchases** support partial returns from the detail screen. Select a line, quantity, settlement and reason. Preview before confirming. Balance reduction, refund and advance restoration are shown separately. Record only money already exchanged. No bank transfer is initiated. Each return revises the original invoice, including its profit period. Refunds are dated when recorded. Purchase charges stay in place. Full reversal uses cancellation. Change history shows previous totals and corrections.
- **Customers and suppliers** include downloadable account statements for completed documents. WhatsApp links open a draft for manual review. Local numbers without an international prefix open the recipient picker. Sharing sends no automated reminders or attachments.
- **Reports** include gross profit by product and category. These allocate discounts proportionally and exclude tax and overhead. Cash reconciliation compares opening cash plus cash activity with the recorded closing count. Editing historical transactions can change the expected amount.
- **Profile → Inventory team** lets an owner grant another account inventory viewing or counting rights. A count changes inventory only after the owner approves it. This does not grant access to billing, customer data or business finances.
- **Profile → Business backup and restore** exports a plaintext JSON business snapshot. Store it securely. Restore requires the original owner ID and an empty business at the same schema version. Test recovery in an isolated project. The snapshot excludes Auth accounts, team memberships, pending counts, avatars and Storage objects. Keep independent database and Storage backups. The app sends the entire snapshot in one request, so large accounts can reach hosting limits.

## New Sale shortcuts

- **Quick billing** opens compact cards for best sellers. Tap a card once per unit. Search and categories still work.
- **Voice** uses English browser dictation where supported. Microphone permission is required and the browser may process audio remotely. **WhatsApp** accepts pasted items. Use commas or new lines, for example `2 kg rice, 3 packets of biscuits`. Remove addresses and phone numbers before matching. Product queries go to Supabase.
- **Scan bill** reads a printed English bill on this device. Check the text for missing rows. A simple row is `Rice 2 50 100` for two units at 50 each. Only item lines are imported. Verify prices, customer, discounts, tax, payment and date at checkout. Existing cart prices take precedence. Staff use catalog prices.
- **Find by photo** ranks Stock photos by colour and layout on the device. This downloads catalog thumbnails in batches and can take time on large catalogs. Frame one product tightly and verify the variant. **Read package label** extracts English text for editing and runs automatically if there are no catalog photos.
- Review items, resolve unmatched products and confirm quantities in stock units before adding to the cart. Saving a sale is a separate action.

### Optional AI identification and handwriting

The local features require no AI key or schema changes. To enable the additional AI buttons, set server-only `SALE_VISION_URL` to a trusted multimodal chat completions endpoint (full HTTPS URL), `SALE_VISION_MODEL` to its model ID, `SALE_VISION_KEY` to its bearer token if required, and `SALE_VISION_USERS` to a comma-separated list of allowed Supabase user UUIDs. Restart the app. The endpoint must accept text and JPEG data URL image parts and return text in `choices[0].message.content`. Configure provider usage limits before enabling paid access. Only pressing the AI button sends the resized photo to that provider. Crop out private details first. Verify extracted text and figures before matching.
