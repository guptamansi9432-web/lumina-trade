-- Add yesterday_sales and flow_yesterday_upi / flow_yesterday_cash to dashboard_stats

create or replace function public.dashboard_stats(p_tz text default 'UTC')
returns jsonb
language sql
stable
set search_path = public
as $$
  with t as (
    select
      (now() at time zone p_tz)::date as today,
      ((now() at time zone p_tz)::date - 1) as yesterday,
      date_trunc('week', now() at time zone p_tz) as wstart,
      date_trunc('month', now() at time zone p_tz) as mstart
  ),
  s as (select * from sales where status = 'completed'),
  flow as (
    select
      p.method,
      p.amount,
      (p.paid_at at time zone p_tz) as local_paid_at
    from payments p
    join s on s.id = p.ref_id
    cross join t
    where p.ref_type = 'sale'
      and p.method in ('upi', 'cash')
      and (p.paid_at at time zone p_tz) >= least(t.wstart, t.mstart, t.yesterday::timestamp)
    union all
    select
      ca.method,
      case when ca.txn_type = 'deposit' then ca.amount else -ca.amount end as amount,
      (ca.created_at at time zone p_tz) as local_paid_at
    from customer_advances ca
    cross join t
    where (ca.txn_type = 'deposit' or (ca.txn_type = 'refund' and ca.sale_id is not null))
      and ca.method in ('upi', 'cash')
      and (ca.sale_id is null or exists (select 1 from s where s.id = ca.sale_id))
      and (ca.created_at at time zone p_tz) >= least(t.wstart, t.mstart, t.yesterday::timestamp)
  )
  select jsonb_build_object(
    'today_sales', coalesce((select sum(total) from s, t where (sale_date at time zone p_tz)::date = t.today), 0),
    'yesterday_sales', coalesce((select sum(total) from s, t where (sale_date at time zone p_tz)::date = t.yesterday), 0),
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
    'flow_today_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at::date = t.today), 0),
    'flow_today_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at::date = t.today), 0),
    'flow_yesterday_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at::date = t.yesterday), 0),
    'flow_yesterday_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at::date = t.yesterday), 0),
    'flow_week_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at >= t.wstart), 0),
    'flow_week_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at >= t.wstart), 0),
    'flow_month_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at >= t.mstart), 0),
    'flow_month_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at >= t.mstart), 0)
  );
$$;

grant execute on function public.dashboard_stats(text) to authenticated, service_role;
