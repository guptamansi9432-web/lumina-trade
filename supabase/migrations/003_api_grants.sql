-- Grant Data API privileges to authenticated (RLS policies enforce per-user isolation)
-- and service_role for all LuminaTrade tables, views, and RPCs.

grant usage on schema public to authenticated, service_role;

-- Full CRUD tables (row access restricted by user_id = auth.uid() RLS)
grant select, insert, update, delete on table
  public.profiles,
  public.categories,
  public.products,
  public.customers,
  public.suppliers,
  public.sales,
  public.sale_items,
  public.purchases,
  public.purchase_items,
  public.expense_categories,
  public.expenses,
  public.counters
to authenticated;

-- Append-only ledger / audit tables (matches SELECT + INSERT RLS policies)
grant select, insert on table
  public.stock_movements,
  public.audit_logs,
  public.payments,
  public.returns
to authenticated;

-- Views (uses security_invoker = true)
grant select on table public.transaction_history to authenticated;

-- Service role access
grant all privileges on all tables in schema public to service_role;
grant all privileges on all sequences in schema public to service_role;
grant all privileges on all routines in schema public to service_role;

-- Lock down signup trigger function from direct Data API RPC calls
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- Reload PostgREST schema cache
notify pgrst, 'reload schema';
