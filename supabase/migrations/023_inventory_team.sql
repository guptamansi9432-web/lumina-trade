-- Membership is per business. It never changes the profile or tenant of either user.
create table public.inventory_members (
  owner_id uuid not null default auth.uid() references auth.users on delete cascade,
  member_id uuid not null references auth.users on delete cascade,
  access_level text not null check(access_level in ('viewer','counter')),
  label text not null check(length(trim(label)) between 1 and 80),
  primary key(owner_id,member_id), check(owner_id<>member_id)
);
create index member_businesses on public.inventory_members(member_id);
alter table public.inventory_members enable row level security;
create policy view_membership on inventory_members for select to authenticated
  using(owner_id=auth.uid() or member_id=auth.uid());
create policy manage_membership on inventory_members for all to authenticated
  using(owner_id=auth.uid() and exists(select 1 from profiles where id=auth.uid() and role='owner'))
  with check(owner_id=auth.uid() and exists(select 1 from profiles where id=auth.uid() and role='owner'));
grant select,insert,update,delete on inventory_members to authenticated;

-- Only these catalog fields are visible outside the owner's normal RLS boundary.
create function public.shared_catalog(p_owner uuid,p_search text default '')
returns table(id uuid,name text,sku text,unit text,current_stock numeric)
language sql stable security definer set search_path='' as $$
  select p.id,p.name,p.sku,p.unit,p.current_stock from public.products p
  where p.user_id=p_owner and p.deleted_at is null and exists(
    select 1 from public.inventory_members m where m.owner_id=p_owner and m.member_id=auth.uid())
  and strpos(lower(concat_ws(' ',p.name,p.sku,p.barcode)),lower(p_search))>0
  order by p.name,p.id limit 50
$$;
revoke all on function public.shared_catalog(uuid,text) from public,anon;
grant execute on function public.shared_catalog(uuid,text) to authenticated;

alter table products add unique(user_id,id);
create table public.inventory_counts(
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null,member_id uuid not null default auth.uid(),
  product_id uuid not null,
  foreign key(owner_id,product_id) references products(user_id,id) on delete cascade,
  expected numeric(12,3) not null, counted numeric(12,3) not null check(counted>=0 and counted<1000000000),
  created_at timestamptz not null default now(),
  foreign key(owner_id,member_id) references inventory_members on delete cascade
);
alter table inventory_counts enable row level security;
create policy read_counts on inventory_counts for select to authenticated using(owner_id=auth.uid() or member_id=auth.uid());
create policy add_counts on inventory_counts for insert to authenticated with check(
  member_id=auth.uid() and exists(select 1 from inventory_members m where m.member_id=auth.uid()
    and m.owner_id=inventory_counts.owner_id and m.access_level='counter'));
create policy clear_counts on inventory_counts for delete to authenticated using(owner_id=auth.uid());
grant select,insert,delete on inventory_counts to authenticated;

create function public.review_count(p_id uuid,p_apply boolean) returns void language plpgsql set search_path=public as $$
declare entry inventory_counts; stock numeric;
begin
  delete from inventory_counts where id=p_id and owner_id=auth.uid() returning * into strict entry;
  if p_apply then
    select current_stock into strict stock from products where id=entry.product_id and user_id=auth.uid() for update;
    if stock<>entry.expected then raise exception 'Stock changed. Request another count.'; end if;
    if stock<>entry.counted then
      perform adjust_stock(entry.product_id,'adjustment',entry.counted-stock,'Count by '||entry.member_id);
    end if;
  end if;
  insert into audit_logs(action,entity,entity_id,details)
    values(case when p_apply then 'approve_count' else 'dismiss_count' end,'product',entry.product_id,to_jsonb(entry));

end;
$$;
grant execute on function public.review_count(uuid,boolean) to authenticated;
notify pgrst,'reload schema';
