-- Keep payments append-only. Corrections have a signed amount and the effective
-- date of the original receipt. recorded_at tracks when the correction was made.
alter table public.payments
  add column is_correction boolean not null default false,
  add column recorded_at timestamptz,
  drop constraint payments_amount_check,
  add constraint payments_signed_amount check (amount > 0 or (is_correction and amount < 0));
alter table public.payments alter column recorded_at set default clock_timestamp();

create schema if not exists trade_internal;
grant usage on schema trade_internal to authenticated, service_role;

-- The caller locks the document and synchronizes its dates first.
create function trade_internal.reconcile_payment(
  kind text, doc uuid, target numeric, old_method payment_method,
  new_method payment_method, doc_date timestamptz
) returns void language plpgsql set search_path = public as $$
declare
  balance numeric;
  remaining numeric;
  entry record;
  removed numeric;
  retained numeric;
begin
  select coalesce(sum(amount), 0) into balance from payments
    where user_id = auth.uid() and ref_type = kind and ref_id = doc;
  remaining := greatest(balance - target, 0);
  if remaining > 0 or old_method <> new_method then
    -- Reduce the newest receipts first. An explicit method change reclassifies
    -- the retained amount on each original date, including split payments.
    for entry in
      select paid_at, method, sum(amount) as net from payments
      where user_id = auth.uid() and ref_type = kind and ref_id = doc
      group by paid_at, method having sum(amount) > 0
      order by paid_at desc, max(recorded_at) desc nulls last, method
    loop
      removed := least(remaining, entry.net);
      remaining := remaining - removed;
      retained := entry.net - removed;
      if old_method <> new_method and entry.method <> new_method then
        removed := entry.net;
        if retained > 0 then
          insert into payments(ref_type,ref_id,amount,method,paid_at,is_correction)
          values (kind,doc,retained,new_method,entry.paid_at,true);
        end if;
      end if;
      if removed > 0 then
        insert into payments(ref_type,ref_id,amount,method,paid_at,is_correction)
        values (kind,doc,-removed,entry.method,entry.paid_at,true);
      end if;
    end loop;
  end if;
  if target > balance then
    insert into payments(ref_type,ref_id,amount,method,paid_at)
    values (kind,doc,target-balance,new_method,doc_date);
  end if;
end;
$$;

-- Reject stale forms after any intervening payment or document change.
create function trade_internal.bump_version() returns trigger language plpgsql as $$
begin
  new.version := old.version + 1;
  return new;
end;
$$;
alter table public.sales add column version integer not null default 1;
alter table public.purchases add column version integer not null default 1;
create trigger sales_version before update on public.sales
  for each row execute function trade_internal.bump_version();
create trigger purchases_version before update on public.purchases
  for each row execute function trade_internal.bump_version();

create function trade_internal.resolve_supplier(supplier uuid, supplier_name text, mobile_number text)
returns uuid language plpgsql set search_path = public as $$
begin
  if supplier is not null then
    if not exists (select 1 from suppliers where id = supplier and user_id = auth.uid() and deleted_at is null)
      then raise exception 'Supplier not found'; end if;
  elsif nullif(trim(supplier_name),'') is not null then
    insert into suppliers(name,mobile) values (trim(supplier_name),nullif(trim(mobile_number),''))
    returning id into supplier;
  end if;
  return supplier;
end;
$$;

-- Validate at storage precision before summing. Lock in product order even
-- when two carts list their products in opposite orders.
create function trade_internal.validate_items(items jsonb, variadic amounts numeric[])
returns void language plpgsql set search_path = public as $$
declare
  item jsonb;
  qty numeric;
  price numeric;
begin
  if jsonb_array_length(coalesce(items, '[]'::jsonb)) = 0 then
    raise exception 'Add at least one item';
  end if;
  if exists (select 1 from unnest(amounts) n where n < 0 or n >= 10000000000 or n <> round(n,2)) then
    raise exception 'Use nonnegative amounts with up to two decimal places';
  end if;
  for item in select value from jsonb_array_elements(items) order by value->>'product_id' loop
    qty := (item->>'quantity')::numeric;
    price := (item->>'unit_price')::numeric;
    if qty is null or qty <= 0 or qty >= 1000000000 or qty <> round(qty,3)
        or price is null or price < 0 or price >= 10000000000 or price <> round(price,2) then
      raise exception 'Invalid item. Use up to 3 decimals for quantity and 2 for price';
    end if;
    perform 1 from products where id = (item->>'product_id')::uuid
      and user_id = auth.uid() and deleted_at is null for update;
    if not found then raise exception 'Product not found'; end if;
  end loop;
end;
$$;

drop function public.create_purchase(uuid, jsonb, numeric, numeric, numeric, payment_method, numeric, text, text, date, text);
create or replace function public.create_purchase(
  p_supplier uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_charges numeric default 0,
  p_tax numeric default 0,
  p_method payment_method default 'cash',
  p_paid numeric default null,
  p_key text default null,
  p_notes text default null,
  p_date date default null,
  p_tz text default 'Asia/Kolkata',
  p_new_name text default null,
  p_new_mobile text default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_id uuid;
  v_item jsonb;
  v_sub numeric := 0;
  v_total numeric;
  v_paid numeric;
  v_ref text;
  v_qty numeric;
  v_price numeric;
  v_pid uuid;
  v_status payment_status;
  v_doc_ts timestamptz := doc_timestamp(p_date, p_tz, null);
begin
  if p_key is not null then
    select id into v_id from purchases where user_id = (select auth.uid()) and idempotency_key = p_key;
    if found then return v_id; end if;
  end if;

  p_supplier := trade_internal.resolve_supplier(p_supplier, p_new_name, p_new_mobile);

  perform trade_internal.validate_items(p_items, p_paid, p_discount, p_tax, p_charges);

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sub := v_sub + (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric;
  end loop;

  v_sub := round(v_sub, 2);
  if coalesce(p_discount, 0) < 0 or coalesce(p_discount, 0) > v_sub then raise exception 'Invalid discount'; end if;
  if coalesce(p_charges,0) < 0 or coalesce(p_tax,0) < 0 then raise exception 'Invalid charges or tax'; end if;
  v_total := v_sub - coalesce(p_discount, 0) + coalesce(p_charges, 0) + coalesce(p_tax, 0);
  v_paid := coalesce(p_paid, v_total);
  if v_paid < 0 or v_paid > v_total then raise exception 'Invalid paid amount'; end if;
  v_status := (case when v_total = 0 then 'paid' when v_paid = 0 then 'unpaid' when v_paid < v_total then 'partial' else 'paid' end)::payment_status;
  v_ref := next_number('purchase', 'PO');

  insert into purchases (
    ref_no, supplier_id, purchase_date, subtotal, discount, additional_charges, tax, total, paid_amount,
    payment_method, payment_status, notes, idempotency_key
  )
  values (
    v_ref, p_supplier, v_doc_ts, v_sub, coalesce(p_discount, 0), coalesce(p_charges, 0), coalesce(p_tax, 0), v_total, v_paid,
    p_method, v_status, p_notes, p_key
  )
  returning id into v_id;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'unit_price')::numeric;
    if v_qty <= 0 or v_price < 0 then raise exception 'Invalid item quantity or price'; end if;
    insert into purchase_items (purchase_id, product_id, quantity, unit_price, line_total)
      values (v_id, v_pid, v_qty, v_price, v_qty * v_price);
    perform apply_stock_movement(v_pid, 'purchase', v_qty, v_price, 'purchase', v_id, v_ref);
  end loop;

  if v_paid > 0 then
    insert into payments (ref_type, ref_id, amount, method, paid_at)
      values ('purchase', v_id, v_paid, p_method, v_doc_ts);
  end if;

  insert into audit_logs (action, entity, entity_id, details)
    values ('create', 'purchase', v_id, jsonb_build_object('ref', v_ref, 'total', v_total, 'purchase_date', v_doc_ts));

  return v_id;
end;
$$;
grant execute on function public.create_purchase(uuid, jsonb, numeric, numeric, numeric, payment_method, numeric, text, text, date, text, text, text) to authenticated, service_role;

drop function public.update_purchase(uuid, uuid, jsonb, numeric, numeric, numeric, payment_method, numeric, text, date, text);
create or replace function public.update_purchase(
  p_id uuid,
  p_supplier uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_charges numeric default 0,
  p_tax numeric default 0,
  p_method payment_method default 'cash',
  p_paid numeric default null,
  p_notes text default null,
  p_date date default null,
  p_tz text default 'Asia/Kolkata',
  p_new_name text default null,
  p_new_mobile text default null,
  p_version integer default null
)
returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_doc purchases;
  v_item jsonb;
  v_sub numeric := 0;
  v_total numeric;
  v_paid numeric;
  v_qty numeric;
  v_price numeric;
  v_pid uuid;
  v_status payment_status;
  v_rec record;
  v_doc_ts timestamptz;
begin
  select * into v_doc from purchases where id = p_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Purchase not found'; end if;
  if p_version is not null and p_version <> v_doc.version then
    raise exception 'This document has changed. Reload it before saving.';
  end if;
  if v_doc.status = 'cancelled' then raise exception 'Cancelled purchases cannot be edited'; end if;

  v_doc_ts := doc_timestamp(p_date, p_tz, v_doc.purchase_date);

  p_supplier := trade_internal.resolve_supplier(p_supplier, p_new_name, p_new_mobile);

  perform trade_internal.validate_items(p_items, p_paid, p_discount, p_tax, p_charges);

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

  v_sub := round(v_sub, 2);
  if coalesce(p_discount, 0) < 0 or coalesce(p_discount, 0) > v_sub then raise exception 'Invalid discount'; end if;
  if coalesce(p_charges, 0) < 0 or coalesce(p_tax, 0) < 0 then raise exception 'Invalid charges or tax'; end if;

  v_total := v_sub - coalesce(p_discount, 0) + coalesce(p_charges, 0) + coalesce(p_tax, 0);
  v_paid := coalesce(p_paid, v_doc.paid_amount);
  if v_paid < 0 or v_paid > v_total then raise exception 'Invalid paid amount'; end if;
  v_status := (case when v_total = 0 then 'paid' when v_paid = 0 then 'unpaid' when v_paid < v_total then 'partial' else 'paid' end)::payment_status;

  for v_rec in
    with old_q as (
      select product_id, sum(quantity) as qty, max(unit_price) as price
      from purchase_items where purchase_id = p_id group by product_id
    ),
    new_q as (
      select (x->>'product_id')::uuid as product_id,
             sum((x->>'quantity')::numeric) as qty,
             max((x->>'unit_price')::numeric) as price
      from jsonb_array_elements(p_items) x group by 1
    )
    select coalesce(n.product_id, o.product_id) as product_id,
           coalesce(n.qty, 0) - coalesce(o.qty, 0) as delta,
           coalesce(n.price, o.price, 0) as price
    from old_q o full outer join new_q n on n.product_id = o.product_id
  loop
    if v_rec.delta > 0 then
      perform apply_stock_movement(v_rec.product_id, 'purchase', v_rec.delta, v_rec.price, 'purchase', p_id, 'Edited ' || v_doc.ref_no);
    elsif v_rec.delta < 0 then
      perform apply_stock_movement(v_rec.product_id, 'purchase_return', v_rec.delta, v_rec.price, 'purchase', p_id, 'Edited ' || v_doc.ref_no);
    end if;
  end loop;

  delete from purchase_items where purchase_id = p_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'product_id')::uuid;
    v_qty := (v_item->>'quantity')::numeric;
    v_price := (v_item->>'unit_price')::numeric;
    insert into purchase_items (purchase_id, product_id, quantity, unit_price, line_total)
      values (p_id, v_pid, v_qty, v_price, v_qty * v_price);
  end loop;

  update purchases
  set supplier_id = p_supplier,
      purchase_date = v_doc_ts,
      updated_at = now(),
      subtotal = v_sub,
      discount = coalesce(p_discount, 0),
      additional_charges = coalesce(p_charges, 0),
      tax = coalesce(p_tax, 0),
      total = v_total,
      paid_amount = v_paid,
      payment_method = p_method,
      payment_status = v_status,
      notes = p_notes
  where id = p_id;

  perform sync_doc_flow_dates('purchase', p_id, v_doc.purchase_date, v_doc_ts, p_tz);

  perform trade_internal.reconcile_payment('purchase', p_id, v_paid,
    v_doc.payment_method, p_method, v_doc_ts);

  insert into audit_logs (action, entity, entity_id, details)
    values ('update', 'purchase', p_id, jsonb_build_object(
      'ref', v_doc.ref_no, 'old_total', v_doc.total, 'new_total', v_total,
      'old_date', v_doc.purchase_date, 'new_date', v_doc_ts,
      'old_method', v_doc.payment_method, 'new_method', p_method,
      'old_paid', v_doc.paid_amount, 'new_paid', v_paid
    ));

  return p_id;
end;
$$;
grant execute on function public.update_purchase(uuid, uuid, jsonb, numeric, numeric, numeric, payment_method, numeric, text, date, text, text, text, integer) to authenticated, service_role;

drop function public.update_sale(uuid, uuid, jsonb, numeric, numeric, payment_method, numeric, text, text, text, numeric, numeric, date, text, boolean);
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
  p_tz text default 'Asia/Kolkata',
  p_refresh_costs boolean default false,
  p_version integer default null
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
  v_old_cost numeric;
  v_cost_changes jsonb := '{}'::jsonb;
  v_qty numeric;
  v_price numeric;
  v_pid uuid;
  v_status payment_status;
  v_old_costs jsonb;
  v_items_changed boolean;
  v_rec record;
  v_bal numeric;
  v_rev_bal numeric;
  v_doc_ts timestamptz;
begin
  select * into v_doc from sales where id = p_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Sale not found'; end if;
  if p_version is not null and p_version <> v_doc.version then
    raise exception 'This document has changed. Reload it before saving.';
  end if;
  if v_doc.status = 'cancelled' then raise exception 'Cancelled sales cannot be edited'; end if;

  if p_refresh_costs and not exists (
    select 1 from profiles where id = (select auth.uid()) and role in ('owner', 'manager')
  ) then
    raise exception 'You cannot update purchase costs';
  end if;

  v_doc_ts := doc_timestamp(p_date, p_tz, v_doc.sale_date);

  perform trade_internal.validate_items(p_items, p_paid, p_discount, p_tax, p_advance_used, p_advance_added);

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

  v_sub := round(v_sub, 2);
  if coalesce(p_discount, 0) < 0 or coalesce(p_discount, 0) > v_sub then raise exception 'Invalid discount'; end if;
  if coalesce(p_tax, 0) < 0 then raise exception 'Invalid tax'; end if;

  if exists (select 1 from profiles where id = auth.uid() and role = 'staff') and exists (
    select 1 from jsonb_array_elements(p_items) x join products p on p.id = (x->>'product_id')::uuid
    where (x->>'unit_price')::numeric <> p.selling_price
      and not exists (select 1 from sale_items i where i.sale_id = p_id and i.product_id = p.id
        and i.unit_price = (x->>'unit_price')::numeric)
  ) then raise exception 'Staff cannot override selling prices'; end if;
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
      -- Already spent deposits may stay on the invoice, but cannot fund new usage.
      if v_rev_bal + v_adv_added < v_adv_used then
        raise exception 'Cannot reduce advance added on this sale: customer already used it';
      end if;
      if v_adv_used > greatest(v_doc.advance_used, v_rev_bal) then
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

      if p_method <> v_doc.payment_method and least(v_adv_added, v_doc.advance_added) > 0 then
        insert into customer_advances(customer_id,sale_id,txn_type,amount,method,notes,created_at)
        values (v_cust,p_id,'refund',least(v_adv_added,v_doc.advance_added),v_doc.payment_method,'Method correction',v_doc_ts),
               (v_cust,p_id,'deposit',least(v_adv_added,v_doc.advance_added),p_method,'Method correction',v_doc_ts);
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
  v_status := (case when v_total = 0 then 'paid' when v_settled = 0 then 'unpaid' when v_settled < v_total then 'partial' else 'paid' end)::payment_status;

  -- Keep original consignment allocations for payment, note and cost edits.
  select exists (
    select 1 from (
      select product_id, quantity, unit_price, 1 as weight from sale_items where sale_id = p_id
      union all
      select (x->>'product_id')::uuid, (x->>'quantity')::numeric, (x->>'unit_price')::numeric, -1
      from jsonb_array_elements(p_items) x
    ) lines group by product_id, quantity, unit_price having sum(weight) <> 0
  ) into v_items_changed;
  if v_items_changed then perform release_other_stock_for_sale(p_id); end if;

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
    v_old_cost := (v_old_costs ->> v_pid::text)::numeric;
    v_cost := v_old_cost;
    if p_refresh_costs or v_old_cost is null then
      select purchase_price into strict v_cost from products
        where id = v_pid and user_id = (select auth.uid());
      if v_old_cost is not null and v_cost <> v_old_cost then
        v_cost_changes := v_cost_changes || jsonb_build_object(
          v_pid::text, jsonb_build_object('old', v_old_cost, 'new', v_cost)
        );
      end if;
    end if;
    insert into sale_items (sale_id, product_id, quantity, unit_price, cost_price, line_total)
      values (p_id, v_pid, v_qty, v_price, v_cost, v_qty * v_price);
  end loop;

  if v_items_changed then perform allocate_other_stock_for_sale(p_id); end if;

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

  perform trade_internal.reconcile_payment('sale', p_id, v_cash_paid,
    v_doc.payment_method, p_method, v_doc_ts);

  insert into audit_logs (action, entity, entity_id, details)
    values ('update', 'sale', p_id, jsonb_build_object(
      'refresh_costs', coalesce(p_refresh_costs, false), 'cost_changes', v_cost_changes,
      'invoice', v_doc.invoice_no, 'old_total', v_doc.total, 'new_total', v_total,
      'old_date', v_doc.sale_date, 'new_date', v_doc_ts,
      'old_method', v_doc.payment_method, 'new_method', p_method,
      'old_paid', v_doc.paid_amount, 'new_paid', v_settled,
      'advance_used', v_adv_used, 'advance_added', v_adv_added
    ));

  return p_id;
end;
$$;
grant execute on function public.update_sale(uuid, uuid, jsonb, numeric, numeric, payment_method, numeric, text, text, text, numeric, numeric, date, text, boolean, integer) to authenticated, service_role;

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

  perform trade_internal.validate_items(p_items, p_paid, p_discount, p_tax, p_advance_used, p_advance_added);

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sub := v_sub + (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric;
  end loop;

  v_sub := round(v_sub, 2);
  if coalesce(p_discount, 0) < 0 or coalesce(p_discount, 0) > v_sub then
    raise exception 'Invalid discount';
  end if;
  if coalesce(p_tax, 0) < 0 then raise exception 'Invalid tax'; end if;

  if exists (select 1 from profiles where id = auth.uid() and role = 'staff') and exists (
    select 1 from jsonb_array_elements(p_items) x join products p on p.id = (x->>'product_id')::uuid
    where (x->>'unit_price')::numeric <> p.selling_price
  ) then raise exception 'Staff cannot override selling prices'; end if;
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
  v_status := (case when v_total = 0 then 'paid' when v_settled = 0 then 'unpaid' when v_settled < v_total then 'partial' else 'paid' end)::payment_status;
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

notify pgrst, 'reload schema';
