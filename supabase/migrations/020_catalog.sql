alter table public.products add column barcode text
  check (barcode is null or barcode ~ '^[[:alnum:]_.-]{1,80}$');
create unique index products_barcode_unique on public.products(user_id,lower(barcode))
  where deleted_at is null and barcode is not null;
create index products_category_name on public.products(user_id,category_id,name,id) where deleted_at is null;
create index products_alerts on public.products(user_id,current_stock,id)
  where deleted_at is null and current_stock <= min_stock;

-- A scan may also be an existing SKU. Keep the two namespaces unambiguous.
create function trade_internal.check_product_code() returns trigger language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 20));
  if exists(select 1 from products where user_id = new.user_id and id <> new.id and deleted_at is null
    and (lower(sku) = lower(new.barcode) or lower(barcode) = lower(new.sku))) then
    raise exception 'This barcode or SKU already identifies another product';
  end if;
  return new;
end;
$$;
create trigger product_code before insert or update of sku,barcode on products
  for each row execute function trade_internal.check_product_code();

create function public.catalog_search(p_query text default '', p_category uuid default null,
  p_offset int default 0, p_exact boolean default false)
returns table(id uuid,name text,sku text,barcode text,unit text,selling_price numeric,
  purchase_price numeric,current_stock numeric,min_stock numeric,stock_status text,
  category_id uuid,image_url text)
language sql stable set search_path = public as $$
  with term as (select lower(trim(coalesce(p_query,''))) as q)
  select p.id,p.name,p.sku,p.barcode,p.unit,p.selling_price,p.purchase_price,
    p.current_stock,p.min_stock,p.stock_status,p.category_id,p.image_url
  from products p cross join term
  where p.user_id = (select auth.uid()) and p.deleted_at is null
    and (p_category is null or p.category_id = p_category)
    and case when p_exact then q in (lower(p.sku),lower(p.barcode))
      else q = '' or not exists (
        select 1 from regexp_split_to_table(q,'\s+') word
        where strpos(lower(concat_ws(' ',p.name,p.sku,p.barcode)),word) = 0)
      end
  order by case when q in (lower(p.sku),lower(p.barcode)) then 0
    when lower(p.name) = q then 1 when starts_with(lower(p.name),q) then 2 else 3 end,p.name,p.id
  limit 25 offset greatest(p_offset,0)
$$;

create function public.party_search(p_kind text, p_query text default '', p_selected uuid default null)
returns table(id uuid,name text,mobile text,advance_balance numeric)
language sql stable set search_path = public as $$
  with parties as (
    select id,name,mobile,advance_balance from customers where p_kind='sale' and deleted_at is null
    union all select id,name,mobile,0 from suppliers where p_kind='purchase' and deleted_at is null
  )
  select * from parties where id=p_selected or strpos(lower(name),lower(trim(p_query)))>0
    or strpos(mobile,trim(p_query))>0 or norm_phone(mobile)=norm_phone(p_query)
  order by (id=p_selected) desc nulls last, (norm_phone(mobile)=norm_phone(p_query)) desc nulls last,name,id limit 40
$$;

-- One import is one insert. Opening stock is posted by the existing product trigger.
create function public.import_products(p_rows jsonb) returns integer
language plpgsql set search_path=public as $$
declare n integer;
begin
  if not exists(select 1 from profiles where id=auth.uid() and role in ('owner','manager')) then
    raise exception 'Only owners and managers can import products';
  end if;
  if jsonb_array_length(p_rows) not between 1 and 500 then raise exception 'Import 1 to 500 products at a time'; end if;
  if exists (select 1 from jsonb_to_recordset(p_rows) r(name text,sku text,unit text,purchase_price numeric,
    selling_price numeric,opening_stock numeric,min_stock numeric)
    where nullif(trim(name),'') is null or nullif(trim(sku),'') is null
    or unit not in ('pcs','pack','box','sachet','bottle','kg','g','L','ml','dozen')
    or purchase_price<>round(purchase_price,2) or selling_price<>round(selling_price,2)
    or opening_stock<>round(opening_stock,3) or min_stock<>round(min_stock,3)
    or least(purchase_price,selling_price,opening_stock,min_stock)<0) then
    raise exception 'Invalid product data';
  end if;
  insert into products(name,sku,barcode,unit,purchase_price,selling_price,opening_stock,min_stock)
    select trim(name),trim(sku),nullif(trim(barcode),''),unit,purchase_price,selling_price,opening_stock,min_stock
    from jsonb_to_recordset(p_rows) r(name text,sku text,barcode text,unit text,purchase_price numeric,
      selling_price numeric,opening_stock numeric,min_stock numeric);
  get diagnostics n = row_count;
  insert into audit_logs(action,entity,details) values('import','product',jsonb_build_object('count',n));
  return n;
end;
$$;
grant execute on function public.catalog_search(text,uuid,integer,boolean),public.party_search(text,text,uuid),
  public.import_products(jsonb) to authenticated;
notify pgrst,'reload schema';
