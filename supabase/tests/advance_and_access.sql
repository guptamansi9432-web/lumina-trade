begin;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
insert into auth.users(id,email) values(auth.uid(),auth.uid()::text || '@example.test');
set local role authenticated;
do $$
declare
  owner_id uuid := auth.uid();
  second_user uuid := gen_random_uuid();
  prod uuid := gen_random_uuid();
  request uuid := gen_random_uuid();
  cust uuid;
  items jsonb;
  original uuid;
  later uuid;
begin
  perform add_customer_advance(null,10,p_request_id=>request,p_details=>'{"name":"New customer"}');
  perform add_customer_advance(null,10,p_request_id=>request,p_details=>'{"name":"New customer"}');
  select id into strict cust from customers where name='New customer';
  insert into products(id,name,sku,opening_stock,purchase_price,selling_price)
    values(prod,'Test','T',10,1,100);
  items := jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',1,'unit_price',100));
  original := create_sale(cust,items,p_advance_added=>50);
  later := create_sale(cust,items,p_advance_used=>60);
  perform update_sale(original,cust,items,p_notes=>'Corrected',p_advance_added=>50);
  begin
    perform update_sale(original,cust,items,p_advance_added=>49);
    raise exception 'Reduced a spent advance';
  exception when raise_exception then
    if sqlerrm not like 'Cannot reduce advance%' then raise; end if;
  end;
  begin
    perform edit_doc_details('sale',original,null,'Transfer',2);
    raise exception 'Changed customer without reversal';
  exception when raise_exception then
    if sqlerrm not like 'Reload the document%' then raise; end if;
  end;
  begin
    perform cancel_sale(original);
    raise exception 'Cancelled a spent advance';
  exception when raise_exception then
    if sqlerrm not like 'Cannot cancel:%' then raise; end if;
  end;
  perform cancel_sale(later);
  perform cancel_sale(original);
  if (select advance_balance from customers where id=cust) is distinct from 10::numeric then
    raise exception 'Wrong final advance balance';
  end if;
  set constraints all immediate;
  begin
    update customers set advance_balance=999 where id=cust;
    raise exception 'Unbalanced advance was saved';
  exception when raise_exception then
    if sqlerrm not like 'Customer advance history%' then raise; end if;
  end;
  begin
    insert into payments(ref_type,ref_id,amount) values('sale',original,999);
    raise exception 'Unbalanced payment was saved';
  exception when raise_exception then
    if sqlerrm not like 'Payment history differs%' then raise; end if;
  end;

  reset role;
  insert into auth.users(id,email) values(second_user,second_user::text || '@example.test');
  set local role authenticated;
  perform set_config('request.jwt.claim.sub',second_user::text,true);
  if exists (select 1 from sales) or exists (select 1 from payments) or exists (select 1 from customers)
      or exists (select 1 from customer_advances) or exists (select 1 from audit_logs) then
    raise exception 'User filters did not isolate financial records';
  end if;
  begin
    perform update_sale(original,cust,items);
    raise exception 'Edited another account';
  exception when raise_exception then
    if sqlerrm <> 'Sale not found' then raise; end if;
  end;
  perform set_config('request.jwt.claim.sub',owner_id::text,true);
end;
$$;
rollback;
