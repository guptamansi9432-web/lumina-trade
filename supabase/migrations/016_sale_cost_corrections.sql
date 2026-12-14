-- Replace the previous signature so calls omitting the flag use the safe default.
drop function if exists public.update_sale(uuid, uuid, jsonb, numeric, numeric, payment_method, numeric, text, text, text, numeric, numeric, date, text);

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
  p_refresh_costs boolean default false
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
  v_rec record;
  v_bal numeric;
  v_rev_bal numeric;
  v_doc_ts timestamptz;
begin
  select * into v_doc from sales where id = p_id and user_id = (select auth.uid()) for update;
  if not found then raise exception 'Sale not found'; end if;
  if v_doc.status = 'cancelled' then raise exception 'Cancelled sales cannot be edited'; end if;

  if p_refresh_costs and not exists (
    select 1 from profiles where id = (select auth.uid()) and role in ('owner', 'manager')
  ) then
    raise exception 'You cannot update purchase costs';
  end if;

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
      'refresh_costs', coalesce(p_refresh_costs, false), 'cost_changes', v_cost_changes,
      'invoice', v_doc.invoice_no, 'old_total', v_doc.total, 'new_total', v_total,
      'old_date', v_doc.sale_date, 'new_date', v_doc_ts,
      'old_paid', v_doc.paid_amount, 'new_paid', v_settled,
      'advance_used', v_adv_used, 'advance_added', v_adv_added
    ));

  return p_id;
end;
$$;

grant execute on function public.update_sale(uuid, uuid, jsonb, numeric, numeric, payment_method, numeric, text, text, text, numeric, numeric, date, text, boolean) to authenticated, service_role;
notify pgrst, 'reload schema';
