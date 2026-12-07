-- Align transaction_history expense timestamps and sales_series chart buckets with Asia/Kolkata

create or replace view public.transaction_history with (security_invoker = true) as
  select m.id, m.txn_no, m.created_at, m.movement_type::text as type, m.product_id, p.name as product_name,
         m.quantity_change as quantity, m.amount, m.previous_stock, m.updated_stock, m.description, m.created_by
  from stock_movements m join products p on p.id = m.product_id
  union all
  select e.id, 'EXP-' || upper(left(e.id::text, 8)), (e.expense_date + e.expense_time) at time zone 'Asia/Kolkata', 'expense', null, null,
         null, e.amount, null, null, e.name, e.user_id
  from expenses e where e.status = 'active';

drop function if exists public.sales_series(text, int);
create function public.sales_series(p_unit text, p_count int, p_tz text default 'Asia/Kolkata')
returns table (bucket timestamptz, total numeric)
language sql
stable
set search_path = public
as $$
  with b as (
    select generate_series(
      date_trunc(p_unit, now() at time zone p_tz) - ((p_count - 1) * ('1 ' || p_unit)::interval),
      date_trunc(p_unit, now() at time zone p_tz),
      ('1 ' || p_unit)::interval
    ) as local_bucket
  )
  select (b.local_bucket at time zone p_tz) as bucket, coalesce(sum(s.total), 0) as total
  from b
  left join sales s on s.status = 'completed' and date_trunc(p_unit, s.sale_date at time zone p_tz) = b.local_bucket
  where p_unit in ('day','week','month','year')
  group by b.local_bucket order by b.local_bucket;
$$;

grant select on table public.transaction_history to authenticated, service_role;
grant execute on function public.sales_series(text, int, text) to authenticated, service_role;
