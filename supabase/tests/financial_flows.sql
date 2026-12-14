begin;
select set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
insert into auth.users (id,email) values (auth.uid(),auth.uid()::text || '@example.test');
set local role authenticated;
do $$
declare
  prod uuid := gen_random_uuid();
  customer uuid := gen_random_uuid();
  token uuid := gen_random_uuid();
  sale uuid;
  purchase uuid;
  items jsonb;
  report jsonb;
  stats jsonb;
  today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  insert into products(id,name,sku,opening_stock,purchase_price,selling_price)
    values(prod,'Test','T',10,60,150);
  insert into customers(id,name) values(customer,'Customer');
  items := jsonb_build_array(jsonb_build_object('product_id',prod,'quantity',1,'unit_price',150));
  perform add_other_stock(prod,'Consignor',1,55);
  sale := create_sale(customer,items,p_discount=>10,p_tax=>14,p_paid=>100,p_key=>'sale-test');
  if create_sale(customer,items,p_key=>'sale-test') <> sale or
    (select sold_qty from other_stock where product_id=prod) <> 1 then
    raise exception 'Sale retry or consignment allocation failed';
  end if;
  perform update_sale(sale,customer,items,p_discount=>10,p_tax=>14,p_paid=>60,p_version=>1);
  perform update_sale(sale,customer,items,p_discount=>10,p_tax=>14,p_paid=>80,p_method=>'upi');
  perform record_payment('sale',sale,20,'cash',token);
  perform record_payment('sale',sale,20,'cash',token);
  begin
    perform update_sale(sale,customer,items,p_version=>1);
    raise exception 'Accepted a stale edit';
  exception when raise_exception then
    if sqlerrm not like 'This document has changed%' then raise; end if;
  end;
  if (select sum(amount) from payments where ref_id=sale) <> 100 or
    (select paid_amount from sales where id=sale) <> 100 then
    raise exception 'Sale payment mismatch';
  end if;
  insert into expenses(name,amount,expense_date) values('Expense',15,today);
  stats := dashboard_stats('Asia/Kolkata');
  report := profit_report(today,today,'Asia/Kolkata');
  if (stats->>'flow_today_cash')::numeric is distinct from 20 or
     (stats->>'flow_today_upi')::numeric is distinct from 80 or
     (stats->>'month_profit')::numeric is distinct from 65 or
     (report->>'net')::numeric is distinct from 65 or
     (report->'trend'->5->>'profit')::numeric is distinct from 65 then
    raise exception 'Payment or profit mismatch: %, %',stats,report;
  end if;
  perform cancel_sale(sale);
  if (select current_stock from products where id=prod) <> 10 or
     (select remaining_qty from other_stock where product_id=prod) <> 1 or
     (dashboard_stats('Asia/Kolkata')->>'flow_today_upi')::numeric <> 0 then
    raise exception 'Sale cancellation did not reverse stock or cash flow';
  end if;

  begin
    perform create_purchase(null,items,p_new_name=>'Rollback',p_paid=>999);
    raise exception 'Accepted an overpayment';
  exception when raise_exception then
    if sqlerrm <> 'Invalid paid amount' then raise; end if;
  end;
  if exists(select 1 from suppliers where name='Rollback') then raise exception 'Orphan supplier'; end if;
  purchase := create_purchase(null,items,p_new_name=>'Supplier',p_key=>'purchase-test');
  perform create_purchase(null,items,p_new_name=>'Supplier',p_key=>'purchase-test');
  perform update_purchase(purchase,null,items,p_paid=>60,p_method=>'upi',p_new_name=>'Replacement');
  if (select count(*) from suppliers) <> 2 or
    (select sum(amount) from payments where ref_id=purchase and method='upi') is distinct from 60::numeric or
    (select sum(amount) from payments where ref_id=purchase) is distinct from 60::numeric then
    raise exception 'Purchase edit or duplicate handling failed';
  end if;
  perform cancel_purchase(purchase);
  if (select current_stock from products where id=prod) <> 10 then raise exception 'Purchase reversal failed'; end if;

  perform add_customer_advance(customer,20,p_request_id=>token);
  perform add_customer_advance(customer,20,p_request_id=>token);
  sale := create_sale(customer,items,p_paid=>100,p_advance_used=>20,p_advance_added=>15);
  perform update_sale(sale,customer,items,p_paid=>90,p_advance_used=>10,p_advance_added=>10,p_method=>'upi');
  if (select advance_balance from customers where id=customer) <> 20 or
     (select sum(amount) from payments where ref_id=sale) <> 90 then
    raise exception 'Advance recalculation failed';
  end if;
  perform cancel_sale(sale);
  if (select advance_balance from customers where id=customer) <> 20 then raise exception 'Advance reversal failed'; end if;
end;
$$;
set constraints all immediate;
rollback;
