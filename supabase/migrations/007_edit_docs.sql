-- Transactional full edit RPCs for purchases and sales (net stock delta ledger updates)

create or replace function public.update_purchase(
  p_id uuid,
  p_supplier uuid,
  p_items jsonb,
  p_discount numeric default 0,
  p_charges numeric default 0,
  p_tax numeric default 0,
  p_method payment_method default 'cash',
  p_paid numeric default null,
  p_notes text default null
) returns uuid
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
begin
  select * into v_doc from purchases where id = p_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Purchase not found'; end if;
  if v_doc.status = 'cancelled' then raise exception 'Cancelled purchases cannot be edited'; end if;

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
  if coalesce(p_charges, 0) < 0 or coalesce(p_tax, 0) < 0 then raise exception 'Invalid charges or tax'; end if;

  v_total := v_sub - coalesce(p_discount, 0) + coalesce(p_charges, 0) + coalesce(p_tax, 0);
  v_paid := coalesce(p_paid, v_doc.paid_amount);
  if v_paid < 0 or v_paid > v_total then raise exception 'Invalid paid amount'; end if;
  v_status := (case when v_paid = 0 then 'unpaid' when v_paid < v_total then 'partial' else 'paid' end)::payment_status;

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

  if v_paid > v_doc.paid_amount then
    insert into payments (ref_type, ref_id, amount, method)
      values ('purchase', p_id, v_paid - v_doc.paid_amount, p_method);
  end if;

  insert into audit_logs (action, entity, entity_id, details)
    values ('update', 'purchase', p_id, jsonb_build_object(
      'ref', v_doc.ref_no, 'old_total', v_doc.total, 'new_total', v_total,
      'old_paid', v_doc.paid_amount, 'new_paid', v_paid
    ));

  return p_id;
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
  p_notes text default null
) returns uuid
language plpgsql
set search_path = public
as $$
declare
  v_doc sales;
  v_item jsonb;
  v_sub numeric := 0;
  v_total numeric;
  v_paid numeric;
  v_cost numeric;
  v_prod_cost numeric;
  v_qty numeric;
  v_price numeric;
  v_pid uuid;
  v_status payment_status;
  v_old_costs jsonb;
  v_rec record;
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
  v_paid := coalesce(p_paid, v_doc.paid_amount);
  if v_paid < 0 or v_paid > v_total then raise exception 'Invalid paid amount'; end if;
  v_status := (case when v_paid = 0 then 'unpaid' when v_paid < v_total then 'partial' else 'paid' end)::payment_status;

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
  set customer_id = p_customer,
      subtotal = v_sub,
      discount = coalesce(p_discount, 0),
      tax = coalesce(p_tax, 0),
      total = v_total,
      paid_amount = v_paid,
      payment_method = p_method,
      payment_status = v_status,
      notes = p_notes
  where id = p_id;

  if v_paid > v_doc.paid_amount then
    insert into payments (ref_type, ref_id, amount, method)
      values ('sale', p_id, v_paid - v_doc.paid_amount, p_method);
  end if;

  insert into audit_logs (action, entity, entity_id, details)
    values ('update', 'sale', p_id, jsonb_build_object(
      'invoice', v_doc.invoice_no, 'old_total', v_doc.total, 'new_total', v_total,
      'old_paid', v_doc.paid_amount, 'new_paid', v_paid
    ));

  return p_id;
end;
$$;

grant execute on function public.update_purchase(uuid, uuid, jsonb, numeric, numeric, numeric, payment_method, numeric, text) to authenticated, service_role;
grant execute on function public.update_sale(uuid, uuid, jsonb, numeric, numeric, payment_method, numeric, text) to authenticated, service_role;
