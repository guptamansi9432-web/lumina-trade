begin;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
insert into auth.users(id,email) values(auth.uid(),auth.uid()::text || '@example.test');
set local role authenticated;
do $$
declare
  prod uuid := gen_random_uuid();
  buyer uuid := gen_random_uuid();
  items jsonb;
  doc uuid;
  line uuid;
  preview jsonb;
begin
  insert into products(id,name,sku,opening_stock,purchase_price,selling_price) values(prod,'Tea','T',10,40,100);
  insert into customers(id,name) values(buyer,'Alice');
  items := jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',3,'unit_price',100));
  doc := create_sale(null,items,p_paid=>240,p_discount=>30,p_tax=>15);
  select id into line from sale_items where sale_id=doc;
  begin
    perform partial_return('sale',doc,1,line,1,null,'cash','Test',false);
    raise exception 'Implicit settlement';
  exception when raise_exception then
    if sqlerrm not like 'Choose how%' then raise; end if;
  end;
  preview := partial_return('sale',doc,1,line,1,'balance_first');
  if (preview->>'refund')::numeric<>50 or (select current_stock from products where id=prod)<>7 then raise exception 'Incorrect preview'; end if;
  perform partial_return('sale',doc,1,line,1,'balance_first','cash','Damaged',false);
  if (select total from sales where id=doc) <>190 or (select current_stock from products where id=prod)<>8 or
     (select sum(amount) from payments where ref_id=doc)<>190 then raise exception 'Sale return failed'; end if;
  doc := create_purchase(null,items,p_paid=>300);
  select id into line from purchase_items where purchase_id=doc;
  perform partial_return('purchase',doc,1,line,1,'refund','upi','Defect',false);
  if (select total from purchases where id=doc)<>200 or (select current_stock from products where id=prod)<>10 then raise exception 'Purchase return failed'; end if;
  perform add_customer_advance(buyer,100,p_request_id=>gen_random_uuid());
  doc := create_sale(buyer,items,p_advance_used=>100);
  select id into line from sale_items where sale_id=doc;
  perform partial_return('sale',doc,1,line,1,'advance_first',null,'Size',false);
  if (select advance_balance from customers where id=buyer)<>100 then raise exception 'Return failed to restore advance'; end if;
end;
$$;
set constraints all immediate;
rollback;
