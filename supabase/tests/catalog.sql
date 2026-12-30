begin;
select set_config('request.jwt.claim.sub',gen_random_uuid()::text,true);
insert into auth.users(id,email) values(auth.uid(),auth.uid()::text || '@example.test');
set local role authenticated;
do $$
declare
  code text;
  batch jsonb := '[{"name":"White flour","sku":"FL-1","barcode":"00023","unit":"kg","purchase_price":18,"selling_price":24,"opening_stock":2,"min_stock":3}]';
begin
  perform import_products(batch);
  if (select name from catalog_search('00023',p_exact=>true)) is distinct from 'White flour'
    or (select current_stock from catalog_search('flour wh')) is distinct from 2::numeric
    or exists(select from catalog_search('002',p_exact=>true))
    or (select stock_status from catalog_search('fl-1',p_exact=>true)) <> 'low' then
    raise exception 'Product lookup, leading zero or stock failed';
  end if;
  begin
    perform import_products(jsonb_set(jsonb_set(batch,'{0,sku}','"TEST"'),'{0,barcode}','"0029"') || batch);
    raise exception 'Duplicate code accepted';
  exception when unique_violation then null;
  end;
  if (select count(*) from products) <> 1 or (select count(*) from stock_movements) <> 1 then
    raise exception 'Import left partial rows';
  end if;
  insert into products(name,sku) values ('Rice','RICE') returning barcode into code;
  if code is null or code !~ '^LT[0-9]{12}$'
    or (select sku from catalog_search(code,p_exact=>true)) is distinct from 'RICE' then
    raise exception 'Generated barcode lookup failed';
  end if;
  update products set barcode=null, sku='RICE2' where sku='RICE';
  if (select barcode from products where sku='RICE2') is distinct from code then
    raise exception 'Product edit invalidated the label';
  end if;
  perform import_products(jsonb_set(batch,'{0,sku}','"FL-2"') #- '{0,barcode}');
  if not exists(select from products where sku='FL-2' and barcode is not null and barcode <> code) then
    raise exception 'Import did not generate a separate barcode';
  end if;
  insert into customers(name,mobile) values('Nora','1234567890');
  if (select name from party_search('sale','45678')) is distinct from 'Nora' then raise exception 'Lookup failed'; end if;
end;
$$;
set constraints all immediate;
rollback;
