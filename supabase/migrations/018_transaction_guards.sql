-- Prevent profile self-promotion and enforce the settings rule for API writes.
revoke insert, delete, update on public.profiles from authenticated;
grant update (full_name,phone,avatar_url,updated_at,business_name,tax_enabled,tax_rate,allow_negative_stock)
  on public.profiles to authenticated;
create function trade_internal.check_settings() returns trigger language plpgsql as $$
begin
  if old.role = 'staff' and current_user = 'authenticated' then
    raise exception 'Only owners and managers can change settings';
  end if;
  return new;
end;
$$;
create trigger settings_permissions before update of business_name,tax_enabled,tax_rate,allow_negative_stock
  on public.profiles for each row execute function trade_internal.check_settings();

-- A unique index resolves simultaneous retries in the same transaction as the money movement.
alter table public.payments add column request_id uuid, add unique(user_id,request_id);
alter table public.customer_advances add column request_id uuid, add unique(user_id,request_id);

drop function public.record_payment(text,uuid,numeric,payment_method);
create function public.record_payment(p_type text, p_id uuid, p_amount numeric,
  p_method payment_method default 'cash', p_request_id uuid default null)
returns void language plpgsql set search_path = public as $$
declare
  v_total numeric;
  v_paid numeric;
  v_status payment_status;
  receipt uuid;
begin
  if p_request_id is null or p_amount is null or p_amount <= 0 or round(p_amount,2) <> p_amount then
    raise exception 'Invalid payment request';
  end if;
  if p_type = 'sale' then
    select total, paid_amount into v_total, v_paid from sales
    where id = p_id and user_id = auth.uid() and status = 'completed' for update;
  elsif p_type = 'purchase' then
    select total, paid_amount into v_total, v_paid from purchases
    where id = p_id and user_id = auth.uid() and status = 'completed' for update;
  else raise exception 'Invalid type'; end if;
  if not found then raise exception 'Record not found'; end if;

  insert into payments(ref_type,ref_id,amount,method,request_id)
    values (p_type,p_id,p_amount,p_method,p_request_id)
    on conflict (user_id,request_id) do nothing returning id into receipt;
  if receipt is null then
    if exists (select 1 from payments where user_id = auth.uid() and request_id = p_request_id
      and ref_id = p_id and ref_type = p_type and amount = p_amount and method = p_method)
      then return; end if;
    raise exception 'Payment request already used. Reload the document.';
  end if;
  v_paid := v_paid + p_amount;
  if v_paid > v_total then raise exception 'Payment exceeds outstanding amount'; end if;
  v_status := case when v_paid = v_total then 'paid'::payment_status else 'partial'::payment_status end;
  if p_type = 'sale' then
    update sales set paid_amount = v_paid, payment_status = v_status, updated_at = now(),
      payment_method = case when paid_amount = advance_used and advance_added = 0 then p_method else payment_method end
      where id = p_id;
  else
    update purchases set paid_amount = v_paid, payment_status = v_status, updated_at = now(),
      payment_method = case when paid_amount = 0 then p_method else payment_method end
      where id = p_id;
  end if;
  insert into audit_logs(action,entity,entity_id,details)
    values ('payment',p_type,p_id,jsonb_build_object('receipt',receipt,'amount',p_amount,'method',p_method));
end;
$$;

-- Optional customer details allow creating/updating the customer and depositing
-- the advance atomically. A retry returns the original deposit before editing.
drop function public.add_customer_advance(uuid,numeric,payment_method,text);
create function public.add_customer_advance(p_customer uuid, p_amount numeric,
  p_method payment_method default 'cash', p_notes text default null,
  p_request_id uuid default null, p_details jsonb default null)
returns uuid language plpgsql set search_path = public as $$
declare
  prior customer_advances;
  target uuid := p_customer;
  receipt uuid;
begin
  if p_request_id is null or p_amount is null or p_amount <= 0 or round(p_amount,2) <> p_amount then
    raise exception 'Invalid advance request';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text || p_request_id::text,0));
  select * into prior from customer_advances where user_id = auth.uid() and request_id = p_request_id;
  if found then
    if prior.amount <> p_amount or prior.method <> p_method or prior.customer_id <> p_customer then
      raise exception 'Advance request already used. Reload the customer.';
    end if;
    return prior.id;
  end if;
  if p_details is not null and nullif(trim(p_details->>'name'),'') is null then
    raise exception 'Customer name is required';
  end if;
  if target is null and p_details is not null then
    insert into customers(name,mobile,email,address)
      values (p_details->>'name',p_details->>'mobile',p_details->>'email',p_details->>'address')
      returning id into target;
  end if;
  perform 1 from customers where id = target and user_id = auth.uid() and deleted_at is null for update;
  if not found then raise exception 'Customer not found'; end if;
  if p_customer is not null and p_details is not null then
    update customers set name = p_details->>'name', mobile = p_details->>'mobile',
      email = p_details->>'email', address = p_details->>'address' where id = target;
  end if;
  update customers set advance_balance = advance_balance + p_amount where id = target;
  insert into customer_advances(customer_id,txn_type,amount,method,notes,request_id)
    values (target,'deposit',p_amount,p_method,coalesce(nullif(trim(p_notes),''),'Direct advance deposit'),p_request_id)
    returning id into receipt;
  insert into audit_logs(action,entity,entity_id,details)
    values ('advance','customer',target,jsonb_build_object('receipt',receipt,'amount',p_amount,'method',p_method));
  return receipt;
end;
$$;

-- Quick edits cannot transfer an advance between customers without the full reversal workflow.
create function public.edit_doc_details(p_kind text, p_id uuid, p_party uuid, p_notes text, p_version integer)
returns void language plpgsql set search_path = public as $$
begin
  if p_kind = 'sale' then
    perform resolve_sale_customer(p_party);
    update sales set customer_id = p_party, notes = p_notes, updated_at = now()
    where id = p_id and user_id = auth.uid() and status = 'completed' and version = p_version
      and (customer_id is not distinct from p_party or (advance_used = 0 and advance_added = 0));
  elsif p_kind = 'purchase' then
    perform trade_internal.resolve_supplier(p_party,null,null);
    update purchases set supplier_id = p_party, notes = p_notes, updated_at = now()
    where id = p_id and user_id = auth.uid() and status = 'completed' and version = p_version;
  else raise exception 'Invalid document type'; end if;
  if not found then raise exception 'Reload the document. Use Edit Sale to transfer customer advances.'; end if;
  insert into audit_logs(action,entity,entity_id,details)
    values ('edit_details',p_kind,p_id,jsonb_build_object('party',p_party));
end;
$$;
grant execute on function public.edit_doc_details(text,uuid,uuid,text,integer),
  public.record_payment(text,uuid,numeric,payment_method,uuid),
  public.add_customer_advance(uuid,numeric,payment_method,text,uuid,jsonb) to authenticated, service_role;
notify pgrst, 'reload schema';

-- Check final balances at transaction end, after all offsetting entries have
-- been written. Existing invoices are not rewritten by this migration.
create function trade_internal.check_payment_balance()
returns trigger language plpgsql set search_path = public as $$
declare
  kind text;
  doc uuid;
  expected numeric;
  actual numeric;
begin
  if tg_table_name = 'payments' then
    kind := new.ref_type;
    doc := new.ref_id;
  else
    kind := case when tg_table_name = 'sales' then 'sale' else 'purchase' end;
    doc := new.id;
  end if;
  if kind = 'sale' then
    select paid_amount - advance_used into expected from sales where id = doc and user_id = new.user_id;
  else
    select paid_amount into expected from purchases where id = doc and user_id = new.user_id;
  end if;
  select coalesce(sum(amount),0) into actual from payments
    where ref_type = kind and ref_id = doc and user_id = new.user_id;
  if expected is null or expected <> actual or expected < 0 then
    raise exception 'Payment history differs from the document. Review the paid amount in Edit before recording a payment.';
  end if;
  return null;
end;
$$;
create constraint trigger check_receipt after insert on public.payments
  deferrable initially deferred for each row execute function trade_internal.check_payment_balance();
create constraint trigger check_sale_balance after insert or update of paid_amount,advance_used on public.sales
  deferrable initially deferred for each row execute function trade_internal.check_payment_balance();
create constraint trigger check_purchase_balance after insert or update of paid_amount on public.purchases
  deferrable initially deferred for each row execute function trade_internal.check_payment_balance();

create function trade_internal.check_advance_balance()
returns trigger language plpgsql set search_path = public as $$
declare
  customer uuid;
  expected numeric;
  actual numeric;
begin
  if tg_table_name = 'customers' then customer := new.id;
  else customer := new.customer_id; end if;
  select advance_balance into expected from customers where id = customer and user_id = new.user_id;
  select coalesce(sum(case when txn_type in ('deposit','reversal') then amount else -amount end),0)
    into actual from customer_advances where customer_id = customer and user_id = new.user_id;
  if expected is distinct from actual then
    raise exception 'Customer advance history does not match the balance';
  end if;
  return null;
end;
$$;
create constraint trigger check_advance_entry after insert on public.customer_advances
  deferrable initially deferred for each row execute function trade_internal.check_advance_balance();
create constraint trigger check_customer_balance after insert or update of advance_balance on public.customers
  deferrable initially deferred for each row execute function trade_internal.check_advance_balance();
