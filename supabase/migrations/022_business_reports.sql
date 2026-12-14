create function public.party_statement(p_kind text,p_party uuid)
returns table(event_time timestamptz,reference text,description text,debit numeric,credit numeric,balance numeric)
language sql stable set search_path=public as $$
  with docs as (
    select id,invoice_no ref,sale_date dt,total,advance_used from sales
      where p_kind='customers' and customer_id=p_party and status='completed'
    union all
    select id,ref_no,purchase_date,total,0 from purchases
      where p_kind='suppliers' and supplier_id=p_party and status='completed'
  ), entries as (
    select dt,ref,'Invoice'::text label,total change,0 rank,id from docs
    union all select dt,ref,'Advance applied',-advance_used,1,id from docs where advance_used>0
    union all select p.paid_at,d.ref,
      (case when p.is_refund then 'Refund' when p.is_correction then 'Correction' else 'Payment' end)||' · '||p.method::text,
      -p.amount,2,p.id from payments p join docs d on d.id=p.ref_id
      where p.ref_type=case when p_kind='customers' then 'sale' else 'purchase' end
  )
  select dt,ref,label,greatest(change,0),greatest(-change,0),
    sum(change) over(order by dt,ref,rank,id) from entries order by dt,ref,rank,id
$$;

create function public.margin_report(p_from date,p_to date,p_tz text,p_category boolean)
returns table(label text,sku text,quantity numeric,revenue numeric,cost numeric,profit numeric)
language sql stable set search_path=public as $$
  with lines as (
    select i.*, s.subtotal-s.discount net,
      sum(i.quantity*i.unit_price) over(partition by s.id) as gross
    from sale_items i join sales s on s.id=i.sale_id
    where s.status='completed' and s.sale_date>=p_from::timestamp at time zone p_tz
      and s.sale_date<(p_to+1)::timestamp at time zone p_tz
  ), grouped as (
    select case when p_category then coalesce(c.name,'Uncategorized') else p.name end as title,
      case when p_category then '' else p.sku end as code, sum(l.quantity) qty,
      sum(coalesce(l.net*l.quantity*l.unit_price/nullif(l.gross,0),0)) rev,
      sum(l.quantity*l.cost_price) cogs
    from lines l join products p on p.id=l.product_id left join categories c on c.id=p.category_id
    group by 1,2
  )
  select title,code,qty,rev,cogs,rev-cogs from grouped order by 6 desc,1,2
$$;

create table public.cash_counts (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  day date not null, opening numeric(14,2) not null check(opening>=0),
  counted numeric(14,2) not null check(counted>=0), notes text, updated_at timestamptz default now(),
  primary key(user_id,day)
);
alter table cash_counts enable row level security;
create policy own_cash_count on cash_counts for all to authenticated
  using(user_id=(select auth.uid())) with check(user_id=(select auth.uid()));
grant select,insert,update on cash_counts to authenticated;
create function public.cash_flow(p_day date,p_tz text) returns jsonb
language sql stable set search_path=public as $$
  with amounts as (
    select p.ref_type kind, sum(p.amount) amount from payments p
    where p.method='cash' and (p.paid_at at time zone p_tz)::date=p_day
      and ((p.ref_type='sale' and exists(select 1 from sales where id=p.ref_id and status='completed'))
       or (p.ref_type='purchase' and exists(select 1 from purchases where id=p.ref_id and status='completed')))
      group by p.ref_type
    union all select 'advance',sum(case when txn_type='deposit' then amount else -amount end)
      from customer_advances a where method='cash' and txn_type in ('deposit','refund')
      and (a.created_at at time zone p_tz)::date=p_day
      and (sale_id is null or exists(select 1 from sales where id=a.sale_id and status='completed'))
    union all select 'expense',sum(amount) from expenses
      where payment_method='cash' and expense_date=p_day and status='active'
  ) select jsonb_object_agg(kind,coalesce(amount,0)) from amounts
$$;
grant execute on function public.cash_flow(date,text),public.margin_report(date,date,text,boolean),
  public.party_statement(text,uuid) to authenticated;
notify pgrst,'reload schema';

-- One snapshot per dashboard render. Limit rows and exclude image data.
create index recent_products_idx on products(user_id,created_at desc) where deleted_at is null;
create index recent_purchases_idx on purchases(user_id,purchase_date desc);
create index audit_entity_idx on audit_logs(user_id,entity,entity_id,created_at desc);
create function public.dashboard_snapshot(p_unit text,p_count int,p_tz text)
returns jsonb language sql stable set search_path=public as $$
  select jsonb_build_object(
    'stats',dashboard_stats(p_tz),
    'series',(select jsonb_agg(x order by bucket) from sales_series(p_unit,least(12,p_count),p_tz) x),
    'recent',(select jsonb_agg(x order by created_at desc) from (
      select id,txn_no,type,product_name,quantity,amount,created_at from transaction_history
      order by created_at desc limit 6) x),
    'lowItems',(select jsonb_agg(x order by current_stock) from (
      select id,name,current_stock,unit from products where deleted_at is null and current_stock<=min_stock
      order by current_stock limit 5) x),
    'newProducts',(select jsonb_agg(x order by created_at desc) from (
      select id,name,current_stock,unit,created_at from products where deleted_at is null
      order by created_at desc limit 3) x),
    'best',(select jsonb_agg(x order by qty desc) from best_selling(5) x),
    'recentSales',(select jsonb_agg(x order by sale_date desc) from (
      select id,invoice_no,total,sale_date from sales order by sale_date desc limit 5) x),
    'recentPurchases',(select jsonb_agg(x order by purchase_date desc) from (
      select id,ref_no,total,purchase_date from purchases order by purchase_date desc limit 5) x)
  )
$$;
grant execute on function public.dashboard_snapshot(text,int,text) to authenticated;
