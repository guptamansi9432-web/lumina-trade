-- One calculation for dashboard, statement and chart. Tax is excluded from profit.
create function trade_internal.profit_totals(p_from date, p_to date, p_tz text)
returns table(revenue numeric, discounts numeric, returned numeric, cogs numeric,
  operating numeric, other_exp numeric, gross numeric, net numeric)
language sql stable set search_path = public as $$
  with s as (
    select id, subtotal, discount from sales where status = 'completed'
      and sale_date >= (p_from::timestamp at time zone p_tz)
      and sale_date < ((p_to+1)::timestamp at time zone p_tz)
  ), income as (
    select coalesce(sum(subtotal),0) as rev, coalesce(sum(discount),0) as disc,
      (select coalesce(sum(amount),0) from returns r where r.ref_type = 'sale'
        and (r.created_at at time zone p_tz)::date between p_from and p_to) as ret,
      (select coalesce(sum(quantity*cost_price),0) from sale_items i join s on s.id = i.sale_id) as cost
    from s
  ), spending as (
    select coalesce(sum(amount) filter (where c.type = 'operating'),0) as op,
           coalesce(sum(amount) filter (where c.type is distinct from 'operating'),0) as oth
    from expenses e left join expense_categories c on c.id = e.category_id
    where e.status = 'active' and e.expense_date between p_from and p_to
  )
  select rev, disc, ret, cost, op, oth, rev-disc-ret-cost, rev-disc-ret-cost-op-oth
  from income cross join spending
$$;

create or replace function public.profit_report(p_from date, p_to date, p_tz text default 'UTC')
returns jsonb language sql stable set search_path = public as $$
  select jsonb_build_object(
    'revenue', revenue, 'discounts', discounts, 'returns', returned, 'cogs', cogs,
    'operating_expenses', operating, 'other_expenses', other_exp, 'gross', gross, 'net', net,
    'categories', coalesce((select jsonb_agg(x order by x.total desc) from (
      select coalesce(c.name,'Uncategorized') as name, coalesce(c.type,'other') as type, sum(e.amount) as total
      from expenses e left join expense_categories c on c.id = e.category_id
      where e.status = 'active' and e.expense_date between p_from and p_to group by 1,2
    ) x), '[]'::jsonb),
    'trend', (select jsonb_agg(jsonb_build_object('month',to_char(m,'Mon'),
      'revenue',t.revenue-t.discounts-t.returned,'expenses',t.operating+t.other_exp,'profit',t.net) order by m)
      from generate_series(date_trunc('month',p_to::timestamp)-interval '5 months',
        date_trunc('month',p_to::timestamp),interval '1 month') m
      cross join lateral trade_internal.profit_totals(m::date,least(p_to,(m+interval '1 month')::date-1),p_tz) t)
  ) from trade_internal.profit_totals(p_from,p_to,p_tz)
$$;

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
    'revenue',   coalesce((select sum(subtotal - discount) from s), 0),
    'purchases', coalesce((select sum(total) from purchases where status = 'completed'), 0),
    'expenses',  coalesce((select sum(amount) from expenses where status = 'active'), 0),
    'inventory_value', coalesce((select sum(current_stock * purchase_price) from products where deleted_at is null), 0),
    'available_stock', coalesce((select sum(current_stock) from products where deleted_at is null), 0),
    'low_stock', (select count(*) from products where deleted_at is null and stock_status = 'low'),
    'out_of_stock', (select count(*) from products where deleted_at is null and stock_status = 'out'),
    'month_revenue', totals.revenue - totals.discounts - totals.returned,
    'month_cogs', totals.cogs,
    'month_expenses', totals.operating + totals.other_exp,
    'month_profit', totals.net,
    'flow_today_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at::date = t.today), 0),
    'flow_today_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at::date = t.today), 0),
    'flow_yesterday_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at::date = t.yesterday), 0),
    'flow_yesterday_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at::date = t.yesterday), 0),
    'flow_week_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at >= t.wstart), 0),
    'flow_week_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at >= t.wstart), 0),
    'flow_month_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at >= t.mstart), 0),
    'flow_month_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at >= t.mstart), 0)
  ) from t bounds cross join lateral trade_internal.profit_totals(bounds.mstart::date,bounds.today,p_tz) totals;
$$;

grant execute on function public.dashboard_stats(text) to authenticated, service_role;
