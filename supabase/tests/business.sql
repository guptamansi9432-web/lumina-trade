begin;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
insert into auth.users(id,email) values(auth.uid(),auth.uid()::text || '@example.test');
set local role authenticated;
do $$
declare
  prod uuid:=gen_random_uuid();
  cust uuid:=gen_random_uuid();
  actor uuid:=auth.uid();
  member uuid:=gen_random_uuid();
  snapshot jsonb;
  count_id uuid;
  day_local date:=(now() at time zone 'Asia/Kolkata')::date;
begin
  -- Capture real data in a subtransaction then restore into the empty account.
  begin
    insert into products(id,name,sku,barcode,purchase_price,selling_price,opening_stock)
      values(prod,'Rice','R','0007',10,15,10);
    insert into customers(id,name) values(cust,'Shop');
    perform create_sale(cust,jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',2,'unit_price',15)),p_paid=>18,p_discount=>2,p_tax=>1);
    insert into cash_counts(day,opening,counted) values(day_local,10,28);
    snapshot:=export_business();
    raise exception 'Fixture rollback';
  exception when raise_exception then
    if sqlerrm<>'Fixture rollback' then raise; end if;
  end;
  perform restore_business(snapshot);
  if (dashboard_snapshot('week',8,'Asia/Kolkata')->'stats'->>'month_profit')::numeric is distinct from 8::numeric then
    raise exception 'Dashboard snapshot failed';
  end if;
  if (select current_stock from products where id=prod) is distinct from 8::numeric or
     (select count(*) from stock_movements)<>2 or
     (select profit from margin_report(day_local,day_local,'Asia/Kolkata',false)) is distinct from 8::numeric or
     (select profit from margin_report(day_local,day_local,'Asia/Kolkata',true)) is distinct from 8::numeric or
     (select sum(debit-credit) from party_statement('customers',cust)) is distinct from 11::numeric or
     (cash_flow(day_local,'Asia/Kolkata')->>'sale')::numeric is distinct from 18::numeric then
    raise exception 'Restore or statement totals failed';
  end if;
  begin
    perform restore_business(snapshot);
    raise exception 'Restored over live records';
  exception when raise_exception then
    if sqlerrm<>'Restore requires an empty business' then raise; end if;
  end;
  set constraints all immediate;
  reset role;
  insert into auth.users(id,email) values(member,member::text || '@example.test');
  set local role authenticated;
  insert into inventory_members(member_id,access_level,label) values(member,'viewer','Helper');
  perform set_config('request.jwt.claim.sub',member::text,true);
  if exists(select from sales) or exists(select from products)
    or (select name from shared_catalog(actor,'0007')) is distinct from 'Rice' then raise exception 'Membership visibility incorrect'; end if;
  begin
    insert into inventory_counts(owner_id,product_id,expected,counted) values(actor,prod,8,7);
    raise exception 'Viewer wrote a count';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  update inventory_members set access_level='counter' where member_id=member;
  perform set_config('request.jwt.claim.sub',member::text,true);
  insert into inventory_counts(owner_id,product_id,expected,counted) values(actor,prod,8,7) returning id into count_id;
  perform set_config('request.jwt.claim.sub',actor::text,true);
  perform review_count(count_id,true);
  if (select current_stock from products where id=prod)<>7 then raise exception 'Count not applied'; end if;
  delete from inventory_members where member_id=member;
  perform set_config('request.jwt.claim.sub',member::text,true);
  if exists(select from shared_catalog(actor)) then raise exception 'Revoke failed'; end if;
end;
$$;
rollback;
