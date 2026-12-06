-- Optimize RLS policies to evaluate auth.uid() once per statement via initPlan
-- and scope policies explicitly to the authenticated role.

do $$ declare t text; begin
  foreach t in array array[
    'categories','products','customers','suppliers','sales','sale_items',
    'purchases','purchase_items','expense_categories','expenses','counters'
  ] loop
    execute format('drop policy if exists own_all on public.%I', t);
    execute format(
      'create policy own_all on public.%I for all to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()))',
      t
    );
  end loop;

  foreach t in array array['stock_movements','audit_logs','payments','returns'] loop
    execute format('drop policy if exists own_sel on public.%I', t);
    execute format('drop policy if exists own_ins on public.%I', t);
    execute format(
      'create policy own_sel on public.%I for select to authenticated using (user_id = (select auth.uid()))',
      t
    );
    execute format(
      'create policy own_ins on public.%I for insert to authenticated with check (user_id = (select auth.uid()))',
      t
    );
  end loop;
end $$;

drop policy if exists own_profile on public.profiles;
create policy own_profile on public.profiles
  for all to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));
