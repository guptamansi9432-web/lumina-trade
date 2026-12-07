-- Add index for completed sale payments flow and extend dashboard_stats with Today / Weekly / Monthly UPI & Cash collections

create index if not exists idx_payments_sale_flow
  on public.payments (ref_id, paid_at)
  include (method, amount)
  where ref_type = 'sale';

create or replace function public.dashboard_stats(p_tz text default 'UTC')
returns jsonb
language sql
stable
set search_path = public
as $$
  with t as (
    select
      (now() at time zone p_tz)::date as today,
      date_trunc('week', now() at time zone p_tz) as wstart,
      date_trunc('month', now() at time zone p_tz) as mstart
  ),
  s as (select * from sales where status = 'completed'),
  sp as (
    select
      p.method,
      p.amount,
      (p.paid_at at time zone p_tz) as local_paid_at
    from payments p
    join s on s.id = p.ref_id
    cross join t
    where p.ref_type = 'sale'
      and p.method in ('upi', 'cash')
      and (p.paid_at at time zone p_tz) >= least(t.wstart, t.mstart)
  )
  select jsonb_build_object(
    'today_sales', coalesce((select sum(total) from s, t where (sale_date at time zone p_tz)::date = t.today), 0),
    'total_items', (select count(*) from products where deleted_at is null),
    'stock_in',  coalesce((select sum(quantity_change) from stock_movements where movement_type in ('purchase','stock_in')), 0),
    'stock_out', coalesce((select sum(-quantity_change) from stock_movements where movement_type in ('sale','stock_out')), 0),
    'revenue',   coalesce((select sum(total) from s), 0),
    'purchases', coalesce((select sum(total) from purchases where status = 'completed'), 0),
    'expenses',  coalesce((select sum(amount) from expenses where status = 'active'), 0),
    'inventory_value', coalesce((select sum(current_stock * purchase_price) from products where deleted_at is null), 0),
    'available_stock', coalesce((select sum(current_stock) from products where deleted_at is null), 0),
    'low_stock', (select count(*) from products where deleted_at is null and stock_status = 'low'),
    'out_of_stock', (select count(*) from products where deleted_at is null and stock_status = 'out'),
    'month_revenue', coalesce((select sum(total) from s, t where (sale_date at time zone p_tz) >= t.mstart), 0),
    'month_cogs', coalesce((select sum(si.quantity * si.cost_price) from sale_items si join s on s.id = si.sale_id, t
                            where (s.sale_date at time zone p_tz) >= t.mstart), 0),
    'month_expenses', coalesce((select sum(amount) from expenses, t where status = 'active' and expense_date >= t.mstart::date), 0),
    'flow_today_upi', coalesce((select sum(amount) from sp, t where method = 'upi' and local_paid_at::date = t.today), 0),
    'flow_today_cash', coalesce((select sum(amount) from sp, t where method = 'cash' and local_paid_at::date = t.today), 0),
    'flow_week_upi', coalesce((select sum(amount) from sp, t where method = 'upi' and local_paid_at >= t.wstart), 0),
    'flow_week_cash', coalesce((select sum(amount) from sp, t where method = 'cash' and local_paid_at >= t.wstart), 0),
    'flow_month_upi', coalesce((select sum(amount) from sp, t where method = 'upi' and local_paid_at >= t.mstart), 0),
    'flow_month_cash', coalesce((select sum(amount) from sp, t where method = 'cash' and local_paid_at >= t.mstart), 0)
  );
$$;

grant execute on function public.dashboard_stats(text) to authenticated, service_role;
