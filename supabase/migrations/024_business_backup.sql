-- Account data only. Keep the dependency order and the table list fixed.
create function trade_internal.backup_tables() returns text[] language sql immutable as $$
  select array['categories','expense_categories','customers','suppliers','products','sales','sale_items',
    'purchases','purchase_items','payments','expenses','returns','customer_advances','stock_movements',
    'other_stock','other_stock_sales','cash_counts','counters','audit_logs']
$$;

create function public.export_business() returns jsonb language plpgsql stable set search_path=public as $$
declare
  t text;
  rows_json jsonb;
  payload jsonb := '{}'::jsonb;
  settings jsonb;
begin
  select jsonb_build_object('business_name',business_name,'tax_enabled',tax_enabled,
    'tax_rate',tax_rate,'allow_negative_stock',allow_negative_stock) into strict settings
    from profiles where id=auth.uid() and role='owner';
  foreach t in array trade_internal.backup_tables() loop
    execute format('select coalesce(jsonb_agg(to_jsonb(r)),''[]'') from public.%I r where user_id=$1',t)
      into rows_json using auth.uid();
    payload := payload || jsonb_build_object(t,rows_json);
  end loop;
  return jsonb_build_object('format','lumina-1','owner',auth.uid(),'created',now(),'settings',settings,'tables',payload);
end;
$$;

create function public.restore_business(p_backup jsonb) returns void
language plpgsql set search_path=public as $$
declare
  t text;
  payload jsonb := p_backup->'tables';
  settings jsonb := p_backup->'settings';
  rows_json jsonb;
  populated boolean;
begin
  perform 1 from profiles where id=auth.uid() and role='owner' for update;
  if not found or p_backup->>'format' is distinct from 'lumina-1'
    or p_backup->>'owner' is distinct from auth.uid()::text or jsonb_typeof(settings) is distinct from 'object'
    then raise exception 'Use the original owner account and a valid Lumina backup'; end if;

  foreach t in array trade_internal.backup_tables() loop
    if jsonb_typeof(payload->t) is distinct from 'array' or exists (
      select from jsonb_array_elements(payload->t) r where r->>'user_id' is distinct from auth.uid()::text
    ) then raise exception 'Invalid data for %',t; end if;
    if t='expense_categories' then continue; end if;
    execute format('select exists(select from public.%I where user_id=$1)',t) into populated using auth.uid();
    if populated then raise exception 'Restore requires an empty business'; end if;
  end loop;
  if exists(select from expense_categories where user_id=auth.uid()
    and (name,type) not in (('Salary','operating'),('Rent','operating'),('Transportation','operating'),
      ('Electricity','operating'),('Packaging','operating'),('Maintenance','operating'),('Other Expenses','other'))) then
    raise exception 'Restore requires an empty business';
  end if;
  delete from expense_categories where user_id=auth.uid();
  foreach t in array trade_internal.backup_tables() loop
    rows_json := payload->t;
    if t='products' then
      -- Avoid generating a second set of opening movements and counter values.
      insert into products(id,user_id,category_id,name,sku,description,unit,purchase_price,selling_price,
        min_stock,image_url,deleted_at,created_at,updated_at,barcode)
      select id,user_id,category_id,name,sku,description,unit,purchase_price,selling_price,
        min_stock,image_url,deleted_at,created_at,updated_at,barcode
        from jsonb_populate_recordset(null::products,rows_json);
      update products p set current_stock=r.current_stock,opening_stock=r.opening_stock
        from jsonb_populate_recordset(null::products,rows_json) r where p.id=r.id and p.user_id=auth.uid();
    else
      execute format('insert into public.%I select * from jsonb_populate_recordset(null::public.%I,$1)',t,t)
        using rows_json;
    end if;
  end loop;
  update profiles set business_name=settings->>'business_name',tax_rate=(settings->>'tax_rate')::numeric,
    tax_enabled=(settings->>'tax_enabled')::boolean,allow_negative_stock=(settings->>'allow_negative_stock')::boolean
    where id=auth.uid();
  insert into audit_logs(action,entity,entity_id,details)
    values('restore','business',auth.uid(),jsonb_build_object('snapshot',p_backup->>'created'));
end;
$$;
revoke execute on function public.export_business(),public.restore_business(jsonb) from public,anon;
grant execute on function public.export_business(),public.restore_business(jsonb) to authenticated;
notify pgrst,'reload schema';
