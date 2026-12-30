-- Extend the existing product_code trigger so imports and purchase entry use
-- the same codes as Stock. The owner lock serializes SKU and barcode checks.
create or replace function trade_internal.check_product_code() returns trigger
language plpgsql set search_path = public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 20));
  if new.barcode is null and new.deleted_at is null then
    -- Clearing the field on edit must not invalidate printed labels.
    if tg_op = 'UPDATE' then new.barcode := old.barcode; end if;
    while new.barcode is null loop
      -- Even-length digit run for compact Code 128 printing.
      new.barcode := 'LT' || lpad(floor(random() * 1000000000000)::bigint::text, 12, '0');
      if exists (select from products where user_id = new.user_id and deleted_at is null
        and lower(new.barcode) in (lower(sku), lower(barcode))) then
        new.barcode := null;
      end if;
    end loop;
  end if;
  if exists(select 1 from products where user_id = new.user_id and id <> new.id and deleted_at is null
    and (lower(sku) = lower(new.barcode) or lower(barcode) = lower(new.sku))) then
    raise exception 'This barcode or SKU already identifies another product';
  end if;
  return new;
end;
$$;

-- Fire the trigger for active products created before this migration.
update public.products set barcode = null where barcode is null and deleted_at is null;
