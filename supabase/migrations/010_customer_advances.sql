-- Customer Advance Balances, Ledger, Mobile Matching & Dashboard Flow Integration

alter table public.customers
  add column if not exists advance_balance numeric(12,2) not null default 0
  constraint customers_advance_balance_nonneg check (advance_balance >= 0);

create index if not exists idx_customers_user_mobile
  on public.customers (user_id, mobile)
  where deleted_at is null and mobile is not null;

alter table public.sales
  add column if not exists advance_used numeric(12,2) not null default 0
  constraint sales_advance_used_nonneg check (advance_used >= 0),
  add column if not exists advance_added numeric(12,2) not null default 0
  constraint sales_advance_added_nonneg check (advance_added >= 0);

create table if not exists public.customer_advances (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  customer_id uuid not null references public.customers(id) on delete restrict,
  sale_id uuid references public.sales(id) on delete set null,
  txn_type text not null check (txn_type in ('deposit', 'used', 'reversal', 'refund')),
  amount numeric(12,2) not null check (amount > 0),
  method payment_method,
  notes text,
  created_at timestamptz not null default now()
);

create index if not exists idx_customer_advances_cust
  on public.customer_advances (customer_id, created_at desc);

create index if not exists idx_customer_advances_flow
  on public.customer_advances (txn_type, created_at)
  include (method, amount, sale_id)
  where txn_type in ('deposit', 'refund');

alter table public.customer_advances enable row level security;

drop policy if exists own_sel on public.customer_advances;
create policy own_sel on public.customer_advances
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists own_ins on public.customer_advances;
create policy own_ins on public.customer_advances
  for insert to authenticated
  with check (user_id = (select auth.uid()));

grant select, insert on table public.customer_advances to authenticated;
grant all privileges on table public.customer_advances to service_role;

create or replace function public.norm_phone(p_raw text)
returns text
language sql
immutable
set search_path = public
as $$
  select case
    when p_raw is null or trim(p_raw) = '' then null
    when length(regexp_replace(trim(p_raw), '\D', '', 'g')) >= 10
      then right(regexp_replace(trim(p_raw), '\D', '', 'g'), 10)
    when length(regexp_replace(trim(p_raw), '\D', '', 'g')) >= 7
      then regexp_replace(trim(p_raw), '\D', '', 'g')
    else lower(trim(p_raw))
  end;
$$;

create or replace function public.resolve_sale_customer(
  p_customer uuid,
  p_name text default null,
  p_mobile text default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_mobile text := nullif(trim(coalesce(p_mobile, '')), '');
  v_norm text := norm_phone(p_mobile);
begin
  if p_customer is not null then
    select id into v_id
    from customers
    where id = p_customer and user_id = (select auth.uid()) and deleted_at is null;
    if not found then raise exception 'Customer not found'; end if;
    return v_id;
  end if;

  if v_norm is not null then
    select id into v_id
    from customers
    where user_id = (select auth.uid())
      and deleted_at is null
      and norm_phone(mobile) = v_norm
    order by created_at asc
    limit 1;
    if found then return v_id; end if;
  end if;

  if v_name is not null then
    insert into customers (name, mobile)
    values (v_name, v_mobile)
    returning id into v_id;
    return v_id;
  end if;

  if v_mobile is not null then
    raise exception 'Customer name is required for new customer';
  end if;

  return null;
end;
$$;

drop function if exists public.create_sale(uuid, jsonb, numeric, numeric, payment_method, numeric, text, text);
create or replace function public.create_sale(
  p_customer uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_tax numeric default 0,
  p_method payment_method default 'cash',
  p_paid numeric default null,
  p_key text default null,
  p_notes text default null,
  p_new_name text default null,
  p_new_mobile text default null,
  p_advance_used numeric default 0,
  p_advance_added numeric default 0
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  v_cust uuid;
  v_item jsonb;
  v_sub numeric := 0;
  v_total numeric;
  v_adv_used numeric := coalesce(p_advance_used, 0);
  v_adv_added numeric := coalesce(p_advance_added, 0);
  v_remaining numeric;
  v_cash_paid numeric;
  v_settled numeric;
  v_cost numeric;
  v_qty numeric;
  v_price numeric;
  v_pid uuid;
  v_inv text;
  v_status payment_status;
  v_bal numeric;
begin
  if p_key is not null then
    select id into v_id from sales where user_id = (select auth.uid()) and idempotency_key = p_key;
    if found then return v_id; end if;
  end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Add at least one item';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sub := v_sub + (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric;
  end loop;

  if coalesce(p_discount, 0) < 0 or coalesce(p_discount, 0) > v_sub then
    raise exception 'Invalid discount';
  end if;
  if coalesce(p_tax, 0) < 0 then raise exception 'Invalid tax'; end if;

  v_total := v_sub - coalesce(p_discount, 0) + coalesce(p_tax, 0);
  if v_adv_used < 0 or v_adv_used > v_total then raise exception 'Invalid advance used amount'; end if;
  if v_adv_added < 0 then raise exception 'Invalid advance added amount'; end if;

  v_cust := resolve_sale_customer(p_customer, p_new_name, p_new_mobile);
  if (v_adv_used > 0 or v_adv_added > 0) and v_cust is null then
    raise exception 'Select or add a customer to use or add advance';
  end if;

  if v_cust is not null and (v_adv_used > 0 or v_adv_added > 0) then
    select advance_balance into v_bal
    from customers
    where id = v_cust and user_id = (select auth.uid()) and deleted_at is null
    for update;
    if v_bal < v_adv_used then
      raise exception 'Insufficient customer advance balance';
    end if;
  end if;

  v_remaining := v_total - v_adv_used;
  v_cash_paid := coalesce(p_paid, v_remaining);
  if v_cash_paid < 0 or v_cash_paid > v_remaining then
    raise exception 'Invalid paid amount';
  end if;

  v_settled := v_adv_used + v_cash_paid;
  v_status := (case when v_settled = 0 then 'unpaid' when v_settled < v_total then 'partial' else 'paid' end)::payment_status;
  v_inv := next_number('invoice', 'INV');

  insert into sales (
    invoice_no, customer_id, subtotal, discount, tax, total, paid_amount,
    advance_used, advance_added, payment_method, payment_status, notes, idempotency_key
  )
  values (
    v_inv, v_cust, v_sub, coalesce(p_discount, 0), coalesce(p_tax, 0), v_total, v_settled,
    v_adv_used, v_adv_added, p_method, v_status, p_notes, p_key
  )
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'unit_price')::numeric;
    if v_qty <= 0 or v_price < 0 then raise exception 'Invalid item quantity or price'; end if;
    select purchase_price into v_cost from products where id = v_pid and user_id = (select auth.uid()) and deleted_at is null;
    if not found then raise exception 'Product not found'; end if;
    insert into sale_items (sale_id, product_id, quantity, unit_price, cost_price, line_total)
      values (v_id, v_pid, v_qty, v_price, v_cost, v_qty * v_price);
    perform apply_stock_movement(v_pid, 'sale', -v_qty, v_price, 'sale', v_id, 'Invoice ' || v_inv);
  end loop;

  if v_cash_paid > 0 then
    insert into payments (ref_type, ref_id, amount, method)
      values ('sale', v_id, v_cash_paid, p_method);
  end if;

  if v_cust is not null and (v_adv_used > 0 or v_adv_added > 0) then
    update customers
    set advance_balance = advance_balance - v_adv_used + v_adv_added
    where id = v_cust;

    if v_adv_used > 0 then
      insert into customer_advances (customer_id, sale_id, txn_type, amount, notes)
        values (v_cust, v_id, 'used', v_adv_used, 'Used on ' || v_inv);
    end if;
    if v_adv_added > 0 then
      insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes)
        values (v_cust, v_id, 'deposit', v_adv_added, p_method, 'Advance added on ' || v_inv);
    end if;
  end if;

  insert into audit_logs (action, entity, entity_id, details)
    values ('create', 'sale', v_id, jsonb_build_object(
      'invoice', v_inv, 'total', v_total, 'advance_used', v_adv_used, 'advance_added', v_adv_added
    ));

  return v_id;
end;
$$;

drop function if exists public.update_sale(uuid, uuid, jsonb, numeric, numeric, payment_method, numeric, text);
create or replace function public.update_sale(
  p_id uuid,
  p_customer uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_tax numeric default 0,
  p_method payment_method default 'cash',
  p_paid numeric default null,
  p_notes text default null,
  p_new_name text default null,
  p_new_mobile text default null,
  p_advance_used numeric default 0,
  p_advance_added numeric default 0
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_doc sales;
  v_cust uuid;
  v_item jsonb;
  v_sub numeric := 0;
  v_total numeric;
  v_adv_used numeric := coalesce(p_advance_used, 0);
  v_adv_added numeric := coalesce(p_advance_added, 0);
  v_remaining numeric;
  v_old_cash_paid numeric;
  v_cash_paid numeric;
  v_settled numeric;
  v_cost numeric;
  v_prod_cost numeric;
  v_qty numeric;
  v_price numeric;
  v_pid uuid;
  v_status payment_status;
  v_old_costs jsonb;
  v_rec record;
  v_bal numeric;
  v_rev_bal numeric;
begin
  select * into v_doc from sales where id = p_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Sale not found'; end if;
  if v_doc.status = 'cancelled' then raise exception 'Cancelled sales cannot be edited'; end if;

  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then
    raise exception 'Add at least one item';
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'unit_price')::numeric;
    if v_qty <= 0 or v_price < 0 then raise exception 'Invalid item quantity or price'; end if;
    if not exists (select 1 from products where id = v_pid and user_id = (select auth.uid()) and deleted_at is null) then
      raise exception 'Product not found';
    end if;
    v_sub := v_sub + v_qty * v_price;
  end loop;

  if coalesce(p_discount, 0) < 0 or coalesce(p_discount, 0) > v_sub then raise exception 'Invalid discount'; end if;
  if coalesce(p_tax, 0) < 0 then raise exception 'Invalid tax'; end if;

  v_total := v_sub - coalesce(p_discount, 0) + coalesce(p_tax, 0);
  if v_adv_used < 0 or v_adv_used > v_total then raise exception 'Invalid advance used amount'; end if;
  if v_adv_added < 0 then raise exception 'Invalid advance added amount'; end if;

  v_cust := resolve_sale_customer(p_customer, p_new_name, p_new_mobile);
  if (v_adv_used > 0 or v_adv_added > 0) and v_cust is null then
    raise exception 'Select or add a customer to use or add advance';
  end if;

  if v_doc.customer_id is not null and v_doc.customer_id is not distinct from v_cust then
    if v_doc.advance_used > 0 or v_doc.advance_added > 0 or v_adv_used > 0 or v_adv_added > 0 then
      select advance_balance into v_bal
      from customers where id = v_cust and user_id = (select auth.uid()) for update;
      v_rev_bal := v_bal + v_doc.advance_used - v_doc.advance_added;
      if v_rev_bal < 0 then
        raise exception 'Cannot reduce advance added on this sale: customer already used it';
      end if;
      if v_rev_bal < v_adv_used then
        raise exception 'Insufficient customer advance balance';
      end if;
      update customers set advance_balance = v_rev_bal - v_adv_used + v_adv_added where id = v_cust;

      if v_adv_used > v_doc.advance_used then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, notes)
          values (v_cust, p_id, 'used', v_adv_used - v_doc.advance_used, 'Updated ' || v_doc.invoice_no);
      elsif v_adv_used < v_doc.advance_used then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, notes)
          values (v_cust, p_id, 'reversal', v_doc.advance_used - v_adv_used, 'Updated ' || v_doc.invoice_no);
      end if;

      if v_adv_added > v_doc.advance_added then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes)
          values (v_cust, p_id, 'deposit', v_adv_added - v_doc.advance_added, p_method, 'Advance updated on ' || v_doc.invoice_no);
      elsif v_adv_added < v_doc.advance_added then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes)
          values (v_cust, p_id, 'refund', v_doc.advance_added - v_adv_added, v_doc.payment_method, 'Advance reduced on ' || v_doc.invoice_no);
      end if;
    end if;
  else
    if v_doc.customer_id is not null and (v_doc.advance_used > 0 or v_doc.advance_added > 0) then
      select advance_balance into v_bal
      from customers where id = v_doc.customer_id and user_id = (select auth.uid()) for update;
      v_rev_bal := v_bal + v_doc.advance_used - v_doc.advance_added;
      if v_rev_bal < 0 then
        raise exception 'Cannot change customer: previous advance from this sale has already been used';
      end if;
      update customers set advance_balance = v_rev_bal where id = v_doc.customer_id;
      if v_doc.advance_used > 0 then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, notes)
          values (v_doc.customer_id, p_id, 'reversal', v_doc.advance_used, 'Customer changed on ' || v_doc.invoice_no);
      end if;
      if v_doc.advance_added > 0 then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes)
          values (v_doc.customer_id, p_id, 'refund', v_doc.advance_added, v_doc.payment_method, 'Customer changed on ' || v_doc.invoice_no);
      end if;
    end if;

    if v_cust is not null and (v_adv_used > 0 or v_adv_added > 0) then
      select advance_balance into v_bal
      from customers where id = v_cust and user_id = (select auth.uid()) for update;
      if v_bal < v_adv_used then
        raise exception 'Insufficient customer advance balance';
      end if;
      update customers set advance_balance = advance_balance - v_adv_used + v_adv_added where id = v_cust;
      if v_adv_used > 0 then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, notes)
          values (v_cust, p_id, 'used', v_adv_used, 'Used on ' || v_doc.invoice_no);
      end if;
      if v_adv_added > 0 then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes)
          values (v_cust, p_id, 'deposit', v_adv_added, p_method, 'Advance added on ' || v_doc.invoice_no);
      end if;
    end if;
  end if;

  v_old_cash_paid := greatest(v_doc.paid_amount - v_doc.advance_used, 0);
  v_remaining := v_total - v_adv_used;
  v_cash_paid := coalesce(p_paid, least(v_old_cash_paid, v_remaining));
  if v_cash_paid < 0 or v_cash_paid > v_remaining then raise exception 'Invalid paid amount'; end if;

  v_settled := v_adv_used + v_cash_paid;
  v_status := (case when v_settled = 0 then 'unpaid' when v_settled < v_total then 'partial' else 'paid' end)::payment_status;

  select coalesce(jsonb_object_agg(product_id::text, cost_price), '{}'::jsonb)
  into v_old_costs
  from (select distinct on (product_id) product_id, cost_price from sale_items where sale_id = p_id) s;

  for v_rec in
    with old_q as (
      select product_id, sum(quantity) as qty, max(unit_price) as price
      from sale_items where sale_id = p_id group by product_id
    ),
    new_q as (
      select (x->>'product_id')::uuid as product_id,
             sum((x->>'quantity')::numeric) as qty,
             max((x->>'unit_price')::numeric) as price
      from jsonb_array_elements(p_items) x group by 1
    )
    select coalesce(n.product_id, o.product_id) as product_id,
           coalesce(o.qty, 0) - coalesce(n.qty, 0) as stock_delta,
           coalesce(n.price, o.price, 0) as price
    from old_q o full outer join new_q n on n.product_id = o.product_id
  loop
    if v_rec.stock_delta < 0 then
      perform apply_stock_movement(v_rec.product_id, 'sale', v_rec.stock_delta, v_rec.price, 'sale', p_id, 'Edited ' || v_doc.invoice_no);
    elsif v_rec.stock_delta > 0 then
      perform apply_stock_movement(v_rec.product_id, 'sale_return', v_rec.stock_delta, v_rec.price, 'sale', p_id, 'Edited ' || v_doc.invoice_no);
    end if;
  end loop;

  delete from sale_items where sale_id = p_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'unit_price')::numeric;
    select purchase_price into v_prod_cost from products where id = v_pid and user_id = (select auth.uid());
    v_cost := coalesce((v_old_costs ->> v_pid::text)::numeric, v_prod_cost, 0);
    insert into sale_items (sale_id, product_id, quantity, unit_price, cost_price, line_total)
      values (p_id, v_pid, v_qty, v_price, v_cost, v_qty * v_price);
  end loop;

  update sales
  set customer_id = v_cust,
      subtotal = v_sub,
      discount = coalesce(p_discount, 0),
      tax = coalesce(p_tax, 0),
      total = v_total,
      paid_amount = v_settled,
      advance_used = v_adv_used,
      advance_added = v_adv_added,
      payment_method = p_method,
      payment_status = v_status,
      notes = p_notes
  where id = p_id;

  if v_cash_paid > v_old_cash_paid then
    insert into payments (ref_type, ref_id, amount, method)
      values ('sale', p_id, v_cash_paid - v_old_cash_paid, p_method);
  end if;

  insert into audit_logs (action, entity, entity_id, details)
    values ('update', 'sale', p_id, jsonb_build_object(
      'invoice', v_doc.invoice_no, 'old_total', v_doc.total, 'new_total', v_total,
      'old_paid', v_doc.paid_amount, 'new_paid', v_settled,
      'advance_used', v_adv_used, 'advance_added', v_adv_added
    ));

  return p_id;
end;
$$;

create or replace function public.cancel_sale(p_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  s sales;
  i record;
  v_bal numeric;
  v_rev numeric;
begin
  select * into s from sales where id = p_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Sale not found'; end if;
  if s.status = 'cancelled' then raise exception 'Sale already cancelled'; end if;

  if s.customer_id is not null and (s.advance_used > 0 or s.advance_added > 0) then
    select advance_balance into v_bal
    from customers where id = s.customer_id and user_id = (select auth.uid()) for update;
    v_rev := v_bal + s.advance_used - s.advance_added;
    if v_rev < 0 then
      raise exception 'Cannot cancel: advance added in this sale has already been used';
    end if;
    update customers set advance_balance = v_rev where id = s.customer_id;
    if s.advance_used > 0 then
      insert into customer_advances (customer_id, sale_id, txn_type, amount, notes)
        values (s.customer_id, p_id, 'reversal', s.advance_used, 'Cancelled ' || s.invoice_no);
    end if;
    if s.advance_added > 0 then
      insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes)
        values (s.customer_id, p_id, 'refund', s.advance_added, s.payment_method, 'Cancelled ' || s.invoice_no);
    end if;
  end if;

  for i in select * from sale_items where sale_id = p_id loop
    perform apply_stock_movement(i.product_id, 'sale_return', i.quantity, i.unit_price, 'sale', p_id, 'Cancelled ' || s.invoice_no);
  end loop;

  update sales set status = 'cancelled', cancelled_at = now() where id = p_id;
  insert into audit_logs (action, entity, entity_id, details)
    values ('cancel', 'sale', p_id, jsonb_build_object('invoice', s.invoice_no));
end;
$$;

create or replace function public.add_customer_advance(
  p_customer uuid,
  p_amount numeric,
  p_method payment_method default 'cash',
  p_notes text default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
begin
  if coalesce(p_amount, 0) <= 0 then
    raise exception 'Advance amount must be greater than 0';
  end if;

  perform 1 from customers
  where id = p_customer and user_id = (select auth.uid()) and deleted_at is null
  for update;
  if not found then raise exception 'Customer not found'; end if;

  update customers set advance_balance = advance_balance + p_amount where id = p_customer;

  insert into customer_advances (customer_id, txn_type, amount, method, notes)
    values (p_customer, 'deposit', p_amount, p_method, coalesce(nullif(trim(coalesce(p_notes, '')), ''), 'Direct advance deposit'))
    returning id into v_id;

  return v_id;
end;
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
      and (p.paid_at at time zone p_tz) >= least(t.wstart, t.mstart)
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
      and (ca.created_at at time zone p_tz) >= least(t.wstart, t.mstart)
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
    'flow_today_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at::date = t.today), 0),
    'flow_today_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at::date = t.today), 0),
    'flow_week_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at >= t.wstart), 0),
    'flow_week_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at >= t.wstart), 0),
    'flow_month_upi', coalesce((select sum(amount) from flow, t where method = 'upi' and local_paid_at >= t.mstart), 0),
    'flow_month_cash', coalesce((select sum(amount) from flow, t where method = 'cash' and local_paid_at >= t.mstart), 0)
  );
$$;

grant execute on function public.norm_phone(text) to authenticated, service_role;
grant execute on function public.resolve_sale_customer(uuid, text, text) to authenticated, service_role;
grant execute on function public.create_sale(uuid, jsonb, numeric, numeric, payment_method, numeric, text, text, text, text, numeric, numeric) to authenticated, service_role;
grant execute on function public.update_sale(uuid, uuid, jsonb, numeric, numeric, payment_method, numeric, text, text, text, numeric, numeric) to authenticated, service_role;
grant execute on function public.cancel_sale(uuid) to authenticated, service_role;
grant execute on function public.add_customer_advance(uuid, numeric, payment_method, text) to authenticated, service_role;
grant execute on function public.dashboard_stats(text) to authenticated, service_role;
