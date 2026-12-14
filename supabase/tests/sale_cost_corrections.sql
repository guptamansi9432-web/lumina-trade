-- Run on a disposable migrated database as the database owner.
begin;
select set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
insert into auth.users (id, email) values (auth.uid(), auth.uid()::text || '@example.test');
set local role authenticated;

do $$
declare
  a uuid := gen_random_uuid();
  b uuid := gen_random_uuid();
  c uuid := gen_random_uuid();
  invoice uuid;
  items jsonb;
  costs jsonb;
begin
  insert into products (id, name, sku, opening_stock, purchase_price)
    values (a, 'Original', 'A', 10, 100), (b, 'Missing cost', 'B', 10, 0), (c, 'New', 'C', 10, 50);
  items := jsonb_build_array(
    jsonb_build_object('product_id', a, 'quantity', 1, 'unit_price', 150),
    jsonb_build_object('product_id', b, 'quantity', 1, 'unit_price', 75)
  );
  invoice := create_sale(null, items);
  update products set purchase_price = 120 where id = a;
  update products set purchase_price = 40 where id = b;

  perform update_sale(invoice, null, items, p_notes => 'Notes only');
  select jsonb_object_agg(product_id, cost_price) into costs from sale_items where sale_id = invoice;
  if costs is distinct from jsonb_build_object(a, 100, b, 0) then
    raise exception 'Default edit changed costs: %', costs;
  end if;

  items := jsonb_set(items, '{0,quantity}', '2') || jsonb_build_array(
    jsonb_build_object('product_id', c, 'quantity', 1, 'unit_price', 80)
  );
  perform update_sale(invoice, null, items, p_refresh_costs => false);
  select jsonb_object_agg(product_id, cost_price) into costs from sale_items where sale_id = invoice;
  if costs is distinct from jsonb_build_object(a, 100, b, 0, c, 50) then
    raise exception 'Quantity edit or new product cost incorrect: %', costs;
  end if;

  perform update_sale(invoice, null, items, p_refresh_costs => true);
  select jsonb_object_agg(product_id, cost_price) into costs from sale_items where sale_id = invoice;
  if costs is distinct from jsonb_build_object(a, 120, b, 40, c, 50) then
    raise exception 'Cost correction failed: %', costs;
  end if;
  if not exists (
    select 1 from audit_logs where entity_id = invoice and action = 'update'
      and details->>'refresh_costs' = 'true'
      and details->'cost_changes' = jsonb_build_object(
        a, jsonb_build_object('old', 100, 'new', 120),
        b, jsonb_build_object('old', 0, 'new', 40))
  ) then
    raise exception 'Incorrect cost correction audit entry';
  end if;
  if (select current_stock from products where id = a) is distinct from 8::numeric then
    raise exception 'Unexpected stock change';
  end if;

  reset role;
  update profiles set role = 'staff' where id = auth.uid();
  set local role authenticated;
  begin
    update profiles set role = 'owner' where id = auth.uid();
    raise exception 'Staff changed their role';
  exception when insufficient_privilege then null;
  end;
  perform update_sale(invoice, null, items, p_notes => 'Staff edit');
  begin
    perform update_sale(invoice, null, items, p_refresh_costs => true);
    raise exception 'Staff cost refresh was unexpectedly allowed';
  exception when raise_exception then
    if sqlerrm <> 'You cannot update purchase costs' then raise; end if;
  end;
end;
$$;
set constraints all immediate;
rollback;
