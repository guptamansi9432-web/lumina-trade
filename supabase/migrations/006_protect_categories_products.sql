-- Prevent deleting categories that contain products and disallow product deletion
alter table public.products
  drop constraint if exists products_category_id_fkey,
  add constraint products_category_id_fkey
    foreign key (category_id) references public.categories(id) on delete restrict;

revoke delete on table public.products from authenticated;

create or replace function public.prevent_product_soft_delete()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null then
    raise exception 'Products cannot be deleted; update the product instead.';
  end if;
  return new;
end;
$$;

drop trigger if exists products_no_soft_delete on public.products;
create trigger products_no_soft_delete
  before update on public.products
  for each row execute function public.prevent_product_soft_delete();
