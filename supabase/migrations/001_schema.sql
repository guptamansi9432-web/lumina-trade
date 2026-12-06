-- LuminaTrade: schema, RLS, transactional business logic
create extension if not exists pgcrypto;

create type payment_method as enum ('cash','upi','bank_transfer','card','other');
create type payment_status as enum ('paid','partial','unpaid');
create type doc_status as enum ('completed','cancelled');
create type movement_type as enum ('opening','purchase','sale','stock_in','stock_out','adjustment','sale_return','purchase_return');

-- ---------- tables (every row is owned by user_id = auth.uid()) ----------
create table profiles (
  id uuid primary key references auth.users on delete cascade,
  full_name text, email text, phone text, avatar_url text, business_name text,
  role text not null default 'owner' check (role in ('owner','manager','staff')),
  allow_negative_stock boolean not null default false,
  tax_enabled boolean not null default false,
  tax_rate numeric(5,2) not null default 0,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);

create table categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, created_at timestamptz not null default now(),
  unique (user_id, name)
);

create table products (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  category_id uuid references categories on delete set null,
  name text not null, sku text not null, description text, unit text not null default 'pcs',
  purchase_price numeric(12,2) not null default 0 check (purchase_price >= 0),
  selling_price numeric(12,2) not null default 0 check (selling_price >= 0),
  opening_stock numeric(12,3) not null default 0 check (opening_stock >= 0),
  current_stock numeric(12,3) not null default 0,
  min_stock numeric(12,3) not null default 0 check (min_stock >= 0),
  image_url text, deleted_at timestamptz,
  stock_status text generated always as (
    case when current_stock <= 0 then 'out' when current_stock <= min_stock then 'low' else 'in' end) stored,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create unique index products_sku_uq on products (user_id, lower(sku)) where deleted_at is null;
create index products_name_idx on products (user_id, lower(name));

create table customers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, mobile text, email text, address text,
  deleted_at timestamptz, created_at timestamptz not null default now()
);
create table suppliers (like customers including all);
alter table suppliers add constraint suppliers_user_fk foreign key (user_id) references auth.users on delete cascade;

create table sales (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  invoice_no text not null, customer_id uuid references customers,
  sale_date timestamptz not null default now(),
  subtotal numeric(12,2) not null, discount numeric(12,2) not null default 0,
  tax numeric(12,2) not null default 0, total numeric(12,2) not null,
  paid_amount numeric(12,2) not null default 0,
  payment_method payment_method not null default 'cash',
  payment_status payment_status not null default 'paid',
  status doc_status not null default 'completed',
  notes text, idempotency_key text, cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, invoice_no), unique (user_id, idempotency_key)
);
create index sales_date_idx on sales (user_id, sale_date desc);
create table sale_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  sale_id uuid not null references sales on delete cascade,
  product_id uuid not null references products,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  cost_price numeric(12,2) not null default 0,   -- snapshot for COGS
  line_total numeric(12,2) not null
);

create table purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ref_no text not null, supplier_id uuid references suppliers,
  purchase_date timestamptz not null default now(),
  subtotal numeric(12,2) not null, discount numeric(12,2) not null default 0,
  additional_charges numeric(12,2) not null default 0, tax numeric(12,2) not null default 0,
  total numeric(12,2) not null, paid_amount numeric(12,2) not null default 0,
  payment_method payment_method not null default 'cash',
  payment_status payment_status not null default 'paid',
  status doc_status not null default 'completed',
  notes text, idempotency_key text, cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, ref_no), unique (user_id, idempotency_key)
);
create table purchase_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  purchase_id uuid not null references purchases on delete cascade,
  product_id uuid not null references products,
  quantity numeric(12,3) not null check (quantity > 0),
  unit_price numeric(12,2) not null check (unit_price >= 0),
  line_total numeric(12,2) not null
);

-- append-only ledger
create table stock_movements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  txn_no text not null, product_id uuid not null references products,
  movement_type movement_type not null,
  quantity_change numeric(12,3) not null,
  previous_stock numeric(12,3) not null, updated_stock numeric(12,3) not null,
  unit_price numeric(12,2) not null default 0, amount numeric(12,2) not null default 0,
  ref_type text, ref_id uuid, description text,
  created_by uuid default auth.uid(), created_at timestamptz not null default now(),
  unique (user_id, txn_no)
);
create index sm_product_idx on stock_movements (user_id, product_id, created_at desc);

create table expense_categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, type text not null default 'operating' check (type in ('operating','other')),
  unique (user_id, name)
);
create table expenses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null, amount numeric(12,2) not null check (amount > 0),
  category_id uuid references expense_categories on delete set null, description text,
  expense_date date not null default current_date, expense_time time not null default current_time,
  payment_method payment_method not null default 'cash',
  status text not null default 'active' check (status in ('active','cancelled')),
  created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create table payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ref_type text not null check (ref_type in ('sale','purchase')), ref_id uuid not null,
  amount numeric(12,2) not null check (amount > 0), method payment_method not null default 'cash',
  paid_at timestamptz not null default now()
);
create table returns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  ref_type text not null, ref_id uuid not null, reason text, amount numeric(12,2) default 0,
  created_at timestamptz not null default now()
);
create table audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  action text not null, entity text not null, entity_id uuid, details jsonb,
  created_at timestamptz not null default now()
);
create table counters (
  user_id uuid not null references auth.users on delete cascade, key text not null,
  value int not null default 0, primary key (user_id, key)
);

-- ---------- RLS ----------
do $$ declare t text; begin
  foreach t in array array['categories','products','customers','suppliers','sales','sale_items','purchases',
    'purchase_items','expense_categories','expenses','counters'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_all on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
  -- append-only tables: select + insert only (no update/delete => auditable)
  foreach t in array array['stock_movements','audit_logs','payments','returns'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy own_sel on %I for select using (user_id = auth.uid())', t);
    execute format('create policy own_ins on %I for insert with check (user_id = auth.uid())', t);
  end loop;
end $$;
alter table profiles enable row level security;
create policy own_profile on profiles for all using (id = auth.uid()) with check (id = auth.uid());

-- ---------- signup: profile + default expense categories ----------
create function handle_new_user() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (id, full_name, email) values (new.id, new.raw_user_meta_data->>'full_name', new.email);
  insert into expense_categories (user_id, name, type) values
    (new.id,'Salary','operating'),(new.id,'Rent','operating'),(new.id,'Transportation','operating'),
    (new.id,'Electricity','operating'),(new.id,'Packaging','operating'),(new.id,'Maintenance','operating'),
    (new.id,'Other Expenses','other');
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function handle_new_user();

-- ---------- helpers ----------
create function next_number(p_key text, p_prefix text) returns text language plpgsql as $$
declare v int;
begin
  insert into counters (user_id, key, value) values (auth.uid(), p_key, 1)
  on conflict (user_id, key) do update set value = counters.value + 1 returning value into v;
  return p_prefix || '-' || to_char(now(), 'YYYY') || '-' || lpad(v::text, 4, '0');
end $$;

-- opening stock => first ledger row
create function products_before_insert() returns trigger language plpgsql as $$
begin new.current_stock := new.opening_stock; return new; end $$;
create trigger products_bi before insert on products for each row execute function products_before_insert();
create function products_after_insert() returns trigger language plpgsql as $$
begin
  if new.opening_stock > 0 then
    insert into stock_movements (user_id, txn_no, product_id, movement_type, quantity_change, previous_stock,
      updated_stock, unit_price, amount, ref_type, ref_id, description)
    values (new.user_id, next_number('txn','TRX'), new.id, 'opening', new.opening_stock, 0, new.opening_stock,
      new.purchase_price, new.opening_stock * new.purchase_price, 'product', new.id, 'Opening stock');
  end if;
  return new;
end $$;
create trigger products_ai after insert on products for each row execute function products_after_insert();

-- single choke point for every stock change (row-locks the product)
create function apply_stock_movement(p_product uuid, p_type movement_type, p_delta numeric, p_unit_price numeric,
  p_ref_type text, p_ref_id uuid, p_desc text) returns void language plpgsql as $$
declare v_prev numeric; v_neg boolean; v_name text;
begin
  select current_stock, name into v_prev, v_name from products where id = p_product and user_id = auth.uid() for update;
  if not found then raise exception 'Product not found'; end if;
  if p_delta < 0 and v_prev + p_delta < 0 then
    select allow_negative_stock into v_neg from profiles where id = auth.uid();
    if not coalesce(v_neg, false) then
      raise exception 'Insufficient stock for "%" (available %, needed %)', v_name, v_prev, -p_delta;
    end if;
  end if;
  update products set current_stock = v_prev + p_delta, updated_at = now() where id = p_product;
  insert into stock_movements (txn_no, product_id, movement_type, quantity_change, previous_stock, updated_stock,
    unit_price, amount, ref_type, ref_id, description)
  values (next_number('txn','TRX'), p_product, p_type, p_delta, v_prev, v_prev + p_delta,
    p_unit_price, abs(p_delta) * p_unit_price, p_ref_type, p_ref_id, p_desc);
end $$;

-- ---------- sales ----------
-- p_items: [{"product_id": "...", "quantity": 2, "unit_price": 295}]
create function create_sale(p_customer uuid, p_items jsonb, p_discount numeric default 0, p_tax numeric default 0,
  p_method payment_method default 'cash', p_paid numeric default null, p_key text default null, p_notes text default null)
returns uuid language plpgsql as $$
declare v_id uuid; v_item jsonb; v_sub numeric := 0; v_total numeric; v_paid numeric; v_cost numeric;
        v_qty numeric; v_price numeric; v_pid uuid; v_inv text; v_status payment_status;
begin
  if p_key is not null then
    select id into v_id from sales where user_id = auth.uid() and idempotency_key = p_key;
    if found then return v_id; end if;           -- duplicate submit
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Add at least one item'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sub := v_sub + (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric;
  end loop;
  if coalesce(p_discount,0) < 0 or p_discount > v_sub then raise exception 'Invalid discount'; end if;
  v_total := v_sub - coalesce(p_discount,0) + coalesce(p_tax,0);
  v_paid := coalesce(p_paid, v_total);
  if v_paid < 0 or v_paid > v_total then raise exception 'Invalid paid amount'; end if;
  v_status := (case when v_paid = 0 then 'unpaid' when v_paid < v_total then 'partial' else 'paid' end)::payment_status;
  v_inv := next_number('invoice','INV');
  insert into sales (invoice_no, customer_id, subtotal, discount, tax, total, paid_amount, payment_method,
                     payment_status, notes, idempotency_key)
  values (v_inv, p_customer, v_sub, coalesce(p_discount,0), coalesce(p_tax,0), v_total, v_paid, p_method,
          v_status, p_notes, p_key) returning id into v_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'product_id')::uuid; v_qty := (v_item->>'quantity')::numeric; v_price := (v_item->>'unit_price')::numeric;
    if v_qty <= 0 or v_price < 0 then raise exception 'Invalid item quantity or price'; end if;
    select purchase_price into v_cost from products where id = v_pid and user_id = auth.uid() and deleted_at is null;
    if not found then raise exception 'Product not found'; end if;
    insert into sale_items (sale_id, product_id, quantity, unit_price, cost_price, line_total)
      values (v_id, v_pid, v_qty, v_price, v_cost, v_qty * v_price);
    perform apply_stock_movement(v_pid, 'sale', -v_qty, v_price, 'sale', v_id, 'Invoice ' || v_inv);
  end loop;
  if v_paid > 0 then insert into payments (ref_type, ref_id, amount, method) values ('sale', v_id, v_paid, p_method); end if;
  insert into audit_logs (action, entity, entity_id, details)
    values ('create', 'sale', v_id, jsonb_build_object('invoice', v_inv, 'total', v_total));
  return v_id;
end $$;

create function cancel_sale(p_id uuid) returns void language plpgsql as $$
declare s sales; i record;
begin
  select * into s from sales where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'Sale not found'; end if;
  if s.status = 'cancelled' then raise exception 'Sale already cancelled'; end if;
  for i in select * from sale_items where sale_id = p_id loop
    perform apply_stock_movement(i.product_id, 'sale_return', i.quantity, i.unit_price, 'sale', p_id, 'Cancelled ' || s.invoice_no);
  end loop;
  update sales set status = 'cancelled', cancelled_at = now() where id = p_id;
  insert into audit_logs (action, entity, entity_id, details) values ('cancel', 'sale', p_id, jsonb_build_object('invoice', s.invoice_no));
end $$;

-- ---------- purchases ----------
create function create_purchase(p_supplier uuid, p_items jsonb, p_discount numeric default 0, p_charges numeric default 0,
  p_tax numeric default 0, p_method payment_method default 'cash', p_paid numeric default null,
  p_key text default null, p_notes text default null)
returns uuid language plpgsql as $$
declare v_id uuid; v_item jsonb; v_sub numeric := 0; v_total numeric; v_paid numeric; v_ref text;
        v_qty numeric; v_price numeric; v_pid uuid; v_status payment_status;
begin
  if p_key is not null then
    select id into v_id from purchases where user_id = auth.uid() and idempotency_key = p_key;
    if found then return v_id; end if;
  end if;
  if jsonb_array_length(coalesce(p_items, '[]'::jsonb)) = 0 then raise exception 'Add at least one item'; end if;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_sub := v_sub + (v_item->>'quantity')::numeric * (v_item->>'unit_price')::numeric;
  end loop;
  if coalesce(p_discount,0) < 0 or p_discount > v_sub then raise exception 'Invalid discount'; end if;
  v_total := v_sub - coalesce(p_discount,0) + coalesce(p_charges,0) + coalesce(p_tax,0);
  v_paid := coalesce(p_paid, v_total);
  if v_paid < 0 or v_paid > v_total then raise exception 'Invalid paid amount'; end if;
  v_status := (case when v_paid = 0 then 'unpaid' when v_paid < v_total then 'partial' else 'paid' end)::payment_status;
  v_ref := next_number('purchase','PO');
  insert into purchases (ref_no, supplier_id, subtotal, discount, additional_charges, tax, total, paid_amount,
                         payment_method, payment_status, notes, idempotency_key)
  values (v_ref, p_supplier, v_sub, coalesce(p_discount,0), coalesce(p_charges,0), coalesce(p_tax,0), v_total, v_paid,
          p_method, v_status, p_notes, p_key) returning id into v_id;
  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pid := (v_item->>'product_id')::uuid; v_qty := (v_item->>'quantity')::numeric; v_price := (v_item->>'unit_price')::numeric;
    if v_qty <= 0 or v_price < 0 then raise exception 'Invalid item quantity or price'; end if;
    insert into purchase_items (purchase_id, product_id, quantity, unit_price, line_total)
      values (v_id, v_pid, v_qty, v_price, v_qty * v_price);
    perform apply_stock_movement(v_pid, 'purchase', v_qty, v_price, 'purchase', v_id, v_ref);
  end loop;
  if v_paid > 0 then insert into payments (ref_type, ref_id, amount, method) values ('purchase', v_id, v_paid, p_method); end if;
  insert into audit_logs (action, entity, entity_id, details)
    values ('create', 'purchase', v_id, jsonb_build_object('ref', v_ref, 'total', v_total));
  return v_id;
end $$;

-- fails (and rolls back) if the stock was already consumed
create function cancel_purchase(p_id uuid) returns void language plpgsql as $$
declare p purchases; i record;
begin
  select * into p from purchases where id = p_id and user_id = auth.uid() for update;
  if not found then raise exception 'Purchase not found'; end if;
  if p.status = 'cancelled' then raise exception 'Purchase already cancelled'; end if;
  for i in select * from purchase_items where purchase_id = p_id loop
    perform apply_stock_movement(i.product_id, 'purchase_return', -i.quantity, i.unit_price, 'purchase', p_id, 'Cancelled ' || p.ref_no);
  end loop;
  update purchases set status = 'cancelled', cancelled_at = now() where id = p_id;
  insert into audit_logs (action, entity, entity_id, details) values ('cancel', 'purchase', p_id, jsonb_build_object('ref', p.ref_no));
end $$;

-- ---------- manual stock changes ----------
-- stock_in / stock_out: positive qty. adjustment: signed qty.
create function adjust_stock(p_product uuid, p_type movement_type, p_qty numeric, p_reason text) returns void
language plpgsql as $$
declare v_delta numeric;
begin
  if p_type not in ('stock_in','stock_out','adjustment') then raise exception 'Invalid movement type'; end if;
  if p_qty = 0 or (p_type <> 'adjustment' and p_qty < 0) then raise exception 'Invalid quantity'; end if;
  if coalesce(trim(p_reason),'') = '' then raise exception 'Reason is required'; end if;
  v_delta := case when p_type = 'stock_out' then -p_qty else p_qty end;
  perform apply_stock_movement(p_product, p_type, v_delta, 0, 'manual', null, p_reason);
  insert into audit_logs (action, entity, entity_id, details)
    values ('adjust', 'product', p_product, jsonb_build_object('type', p_type, 'qty', v_delta, 'reason', p_reason));
end $$;

-- settle outstanding balance
create function record_payment(p_type text, p_id uuid, p_amount numeric, p_method payment_method default 'cash')
returns void language plpgsql as $$
declare v_total numeric; v_paid numeric; v_new numeric; v_status payment_status;
begin
  if p_type = 'sale' then select total, paid_amount into v_total, v_paid from sales where id = p_id and user_id = auth.uid() and status = 'completed' for update;
  elsif p_type = 'purchase' then select total, paid_amount into v_total, v_paid from purchases where id = p_id and user_id = auth.uid() and status = 'completed' for update;
  else raise exception 'Invalid type'; end if;
  if not found then raise exception 'Record not found'; end if;
  v_new := v_paid + p_amount;
  if p_amount <= 0 or v_new > v_total then raise exception 'Invalid payment amount'; end if;
  v_status := (case when v_new = v_total then 'paid' else 'partial' end)::payment_status;
  if p_type = 'sale' then update sales set paid_amount = v_new, payment_status = v_status where id = p_id;
  else update purchases set paid_amount = v_new, payment_status = v_status where id = p_id; end if;
  insert into payments (ref_type, ref_id, amount, method) values (p_type, p_id, p_amount, p_method);
end $$;

-- ---------- dashboard ----------
create function dashboard_stats(p_tz text default 'UTC') returns jsonb language sql stable as $$
  with t as (select (now() at time zone p_tz)::date as today, date_trunc('month', now() at time zone p_tz) as mstart),
  s as (select * from sales where status = 'completed')
  select jsonb_build_object(
    'today_sales', coalesce((select sum(total) from s, t where (sale_date at time zone p_tz)::date = t.today), 0),
    'total_items', (select count(*) from products where deleted_at is null),
    'stock_in',  coalesce((select sum(quantity_change) from stock_movements where movement_type in ('purchase','stock_in')), 0),
    'stock_out', coalesce((select sum(-quantity_change) from stock_movements where movement_type in ('sale','stock_out')), 0),
    'revenue',   coalesce((select sum(total) from s), 0),
    'purchases', coalesce((select sum(total) from purchases where status = 'completed'), 0),
    'expenses',  coalesce((select sum(amount) from expenses where status = 'active'), 0),
    'inventory_value', coalesce((select sum(current_stock * purchase_price) from products where deleted_at is null), 0),
    'available_stock', coalesce((select sum(current_stock) from products where deleted_at is null), 0),
    'low_stock', (select count(*) from products where deleted_at is null and stock_status = 'low'),
    'out_of_stock', (select count(*) from products where deleted_at is null and stock_status = 'out'),
    'month_revenue', coalesce((select sum(total) from s, t where (sale_date at time zone p_tz) >= t.mstart), 0),
    'month_cogs', coalesce((select sum(si.quantity * si.cost_price) from sale_items si join s on s.id = si.sale_id, t
                            where (s.sale_date at time zone p_tz) >= t.mstart), 0),
    'month_expenses', coalesce((select sum(amount) from expenses, t where status = 'active' and expense_date >= t.mstart::date), 0)
  );
$$;

create function sales_series(p_unit text, p_count int) returns table (bucket timestamptz, total numeric)
language sql stable as $$
  select b.bucket, coalesce(sum(s.total), 0)
  from generate_series(date_trunc(p_unit, now()) - ((p_count - 1) * ('1 ' || p_unit)::interval),
                       date_trunc(p_unit, now()), ('1 ' || p_unit)::interval) as b(bucket)
  left join sales s on s.status = 'completed' and date_trunc(p_unit, s.sale_date) = b.bucket
  where p_unit in ('day','week','month','year')
  group by b.bucket order by b.bucket;
$$;

-- unified history (sales/purchases appear through their stock rows; expenses added)
create view transaction_history with (security_invoker = true) as
  select m.id, m.txn_no, m.created_at, m.movement_type::text as type, m.product_id, p.name as product_name,
         m.quantity_change as quantity, m.amount, m.previous_stock, m.updated_stock, m.description, m.created_by
  from stock_movements m join products p on p.id = m.product_id
  union all
  select e.id, 'EXP-' || upper(left(e.id::text, 8)), (e.expense_date + e.expense_time)::timestamptz, 'expense', null, null,
         null, e.amount, null, null, e.name, e.user_id
  from expenses e where e.status = 'active';

-- avatars
insert into storage.buckets (id, name, public) values ('avatars','avatars',true) on conflict do nothing;
create policy avatars_rw on storage.objects for all
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
create policy avatars_read on storage.objects for select using (bucket_id = 'avatars');
