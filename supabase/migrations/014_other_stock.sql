-- Other Stock (Third-Party / Consignment Stock) tracking with FIFO deduction on sales and Edit/Cancel reversal

create table if not exists public.other_stock (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  owner_name text not null,
  initial_qty numeric(12,3) not null check (initial_qty > 0),
  remaining_qty numeric(12,3) not null check (remaining_qty >= 0),
  sold_qty numeric(12,3) not null default 0 check (sold_qty >= 0),
  unit_rate numeric(12,2) not null default 0 check (unit_rate >= 0),
  sold_amount numeric(12,2) not null default 0 check (sold_amount >= 0),
  status text not null default 'active' check (status in ('active', 'sold_out', 'removed')),
  notes text,
  created_at timestamptz not null default now(),
  sold_out_at timestamptz
);

create index if not exists idx_other_stock_fifo
  on public.other_stock (user_id, product_id, created_at asc)
  where status = 'active' and remaining_qty > 0;

create index if not exists idx_other_stock_user_status
  on public.other_stock (user_id, status, created_at desc);

create table if not exists public.other_stock_sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  other_stock_id uuid not null references public.other_stock(id) on delete cascade,
  sale_id uuid not null references public.sales(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  quantity numeric(12,3) not null check (quantity > 0),
  sale_amount numeric(12,2) not null default 0,
  owed_amount numeric(12,2) not null default 0,
  created_at timestamptz not null default now()
);

create index if not exists idx_other_stock_sales_sale
  on public.other_stock_sales (sale_id);

create index if not exists idx_other_stock_sales_item
  on public.other_stock_sales (other_stock_id, created_at desc);

alter table public.other_stock enable row level security;
alter table public.other_stock_sales enable row level security;

drop policy if exists own_all on public.other_stock;
create policy own_all on public.other_stock
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists own_all on public.other_stock_sales;
create policy own_all on public.other_stock_sales
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

grant select, insert, update, delete on table public.other_stock to authenticated;
grant select, insert, update, delete on table public.other_stock_sales to authenticated;
grant all privileges on table public.other_stock to service_role;
grant all privileges on table public.other_stock_sales to service_role;

create or replace function public.add_other_stock(
  p_product uuid,
  p_owner text,
  p_qty numeric,
  p_rate numeric default null,
  p_notes text default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_owner text := nullif(trim(coalesce(p_owner, '')), '');
  v_prod public.products;
  v_allocated numeric;
  v_rate numeric;
  v_id uuid;
begin
  if v_owner is null then raise exception 'Owner name is required'; end if;
  if coalesce(p_qty, 0) <= 0 then raise exception 'Quantity must be greater than 0'; end if;
  if p_rate is not null and p_rate < 0 then raise exception 'Rate cannot be negative'; end if;

  select * into v_prod
  from products
  where id = p_product and user_id = v_uid and deleted_at is null
  for update;
  if not found then raise exception 'Product not found'; end if;

  select coalesce(sum(remaining_qty), 0) into v_allocated
  from other_stock
  where user_id = v_uid and product_id = p_product and status = 'active' and remaining_qty > 0;

  if v_allocated + p_qty > v_prod.current_stock then
    raise exception 'Only % % unallocated in Stock Management (available: %, already in Other Stock: %)',
      greatest(v_prod.current_stock - v_allocated, 0), v_prod.unit, v_prod.current_stock, v_allocated;
  end if;

  v_rate := coalesce(p_rate, v_prod.purchase_price, 0);

  insert into other_stock (
    product_id, owner_name, initial_qty, remaining_qty, unit_rate, notes
  )
  values (
    p_product, v_owner, p_qty, p_qty, v_rate, nullif(trim(coalesce(p_notes, '')), '')
  )
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.allocate_other_stock_for_sale(p_sale_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_line record;
  v_os record;
  v_need numeric;
  v_take numeric;
  v_owed numeric;
  v_sale_amt numeric;
  v_new_rem numeric;
begin
  for v_line in
    select
      product_id,
      sum(quantity) as qty,
      case when sum(quantity) > 0 then sum(line_total) / sum(quantity) else 0 end as unit_price
    from sale_items
    where sale_id = p_sale_id and user_id = v_uid
    group by product_id
  loop
    v_need := v_line.qty;
    for v_os in
      select *
      from other_stock
      where user_id = v_uid
        and product_id = v_line.product_id
        and status = 'active'
        and remaining_qty > 0
      order by created_at asc, id asc
      for update
    loop
      exit when v_need <= 0;
      v_take := least(v_need, v_os.remaining_qty);
      v_new_rem := v_os.remaining_qty - v_take;
      v_owed := round(v_take * v_os.unit_rate, 2);
      v_sale_amt := round(v_take * v_line.unit_price, 2);

      update other_stock
      set remaining_qty = v_new_rem,
          sold_qty = sold_qty + v_take,
          sold_amount = sold_amount + v_owed,
          status = case when v_new_rem <= 0 then 'sold_out' else 'active' end,
          sold_out_at = case when v_new_rem <= 0 then now() else null end
      where id = v_os.id;

      insert into other_stock_sales (
        other_stock_id, sale_id, product_id, quantity, sale_amount, owed_amount
      )
      values (
        v_os.id, p_sale_id, v_line.product_id, v_take, v_sale_amt, v_owed
      );

      v_need := v_need - v_take;
    end loop;
  end loop;
end;
$$;

create or replace function public.release_other_stock_for_sale(p_sale_id uuid)
returns void
language plpgsql
set search_path = public
as $$
declare
  v_uid uuid := (select auth.uid());
  v_alloc record;
begin
  for v_alloc in
    select *
    from other_stock_sales
    where sale_id = p_sale_id and user_id = v_uid
    for update
  loop
    update other_stock
    set remaining_qty = remaining_qty + v_alloc.quantity,
        sold_qty = greatest(sold_qty - v_alloc.quantity, 0),
        sold_amount = greatest(sold_amount - v_alloc.owed_amount, 0),
        status = case when status = 'removed' then 'removed' else 'active' end,
        sold_out_at = case when status = 'removed' then sold_out_at else null end
    where id = v_alloc.other_stock_id and user_id = v_uid;
  end loop;

  delete from other_stock_sales where sale_id = p_sale_id and user_id = v_uid;
end;
$$;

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
  p_advance_added numeric default 0,
  p_date date default null,
  p_tz text default 'Asia/Kolkata'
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
  v_doc_ts timestamptz := doc_timestamp(p_date, p_tz, null);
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
    invoice_no, customer_id, sale_date, subtotal, discount, tax, total, paid_amount,
    advance_used, advance_added, payment_method, payment_status, notes, idempotency_key
  )
  values (
    v_inv, v_cust, v_doc_ts, v_sub, coalesce(p_discount, 0), coalesce(p_tax, 0), v_total, v_settled,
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

  perform allocate_other_stock_for_sale(v_id);

  if v_cash_paid > 0 then
    insert into payments (ref_type, ref_id, amount, method, paid_at)
      values ('sale', v_id, v_cash_paid, p_method, v_doc_ts);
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
      insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes, created_at)
        values (v_cust, v_id, 'deposit', v_adv_added, p_method, 'Advance added on ' || v_inv, v_doc_ts);
    end if;
  end if;

  insert into audit_logs (action, entity, entity_id, details)
    values ('create', 'sale', v_id, jsonb_build_object(
      'invoice', v_inv, 'total', v_total, 'sale_date', v_doc_ts,
      'advance_used', v_adv_used, 'advance_added', v_adv_added
    ));

  return v_id;
end;
$$;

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
  p_advance_added numeric default 0,
  p_date date default null,
  p_tz text default 'Asia/Kolkata'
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
  v_doc_ts timestamptz;
begin
  select * into v_doc from sales where id = p_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Sale not found'; end if;
  if v_doc.status = 'cancelled' then raise exception 'Cancelled sales cannot be edited'; end if;

  v_doc_ts := doc_timestamp(p_date, p_tz, v_doc.sale_date);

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
        insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes, created_at)
          values (v_cust, p_id, 'deposit', v_adv_added - v_doc.advance_added, p_method, 'Advance updated on ' || v_doc.invoice_no, v_doc_ts);
      elsif v_adv_added < v_doc.advance_added then
        insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes, created_at)
          values (v_cust, p_id, 'refund', v_doc.advance_added - v_adv_added, v_doc.payment_method, 'Advance reduced on ' || v_doc.invoice_no, v_doc_ts);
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
        insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes, created_at)
          values (v_doc.customer_id, p_id, 'refund', v_doc.advance_added, v_doc.payment_method, 'Customer changed on ' || v_doc.invoice_no, v_doc_ts);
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
        insert into customer_advances (customer_id, sale_id, txn_type, amount, method, notes, created_at)
          values (v_cust, p_id, 'deposit', v_adv_added, p_method, 'Advance added on ' || v_doc.invoice_no, v_doc_ts);
      end if;
    end if;
  end if;

  v_old_cash_paid := greatest(v_doc.paid_amount - v_doc.advance_used, 0);
  v_remaining := v_total - v_adv_used;
  v_cash_paid := coalesce(p_paid, least(v_old_cash_paid, v_remaining));
  if v_cash_paid < 0 or v_cash_paid > v_remaining then raise exception 'Invalid paid amount'; end if;

  v_settled := v_adv_used + v_cash_paid;
  v_status := (case when v_settled = 0 then 'unpaid' when v_settled < v_total then 'partial' else 'paid' end)::payment_status;

  perform release_other_stock_for_sale(p_id);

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
    v_cost := coalesce(v_prod_cost, (v_old_costs ->> v_pid::text)::numeric, 0);
    insert into sale_items (sale_id, product_id, quantity, unit_price, cost_price, line_total)
      values (p_id, v_pid, v_qty, v_price, v_cost, v_qty * v_price);
  end loop;

  perform allocate_other_stock_for_sale(p_id);

  update sales
  set customer_id = v_cust,
      sale_date = v_doc_ts,
      updated_at = now(),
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

  perform sync_doc_flow_dates('sale', p_id, v_doc.sale_date, v_doc_ts, p_tz);

  if v_cash_paid > v_old_cash_paid then
    insert into payments (ref_type, ref_id, amount, method, paid_at)
      values ('sale', p_id, v_cash_paid - v_old_cash_paid, p_method, v_doc_ts);
  end if;

  insert into audit_logs (action, entity, entity_id, details)
    values ('update', 'sale', p_id, jsonb_build_object(
      'invoice', v_doc.invoice_no, 'old_total', v_doc.total, 'new_total', v_total,
      'old_date', v_doc.sale_date, 'new_date', v_doc_ts,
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

  perform release_other_stock_for_sale(p_id);

  for i in select * from sale_items where sale_id = p_id loop
    perform apply_stock_movement(i.product_id, 'sale_return', i.quantity, i.unit_price, 'sale', p_id, 'Cancelled ' || s.invoice_no);
  end loop;

  update sales set status = 'cancelled', cancelled_at = now() where id = p_id;
  insert into audit_logs (action, entity, entity_id, details)
    values ('cancel', 'sale', p_id, jsonb_build_object('invoice', s.invoice_no));
end;
$$;

grant execute on function public.add_other_stock(uuid, text, numeric, numeric, text) to authenticated, service_role;
grant execute on function public.allocate_other_stock_for_sale(uuid) to authenticated, service_role;
grant execute on function public.release_other_stock_for_sale(uuid) to authenticated, service_role;
