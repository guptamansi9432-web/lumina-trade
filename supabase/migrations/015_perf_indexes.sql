-- Add covering indexes for foreign keys on high-traffic tables

create index if not exists idx_sale_items_sale_id
  on public.sale_items (sale_id);

create index if not exists idx_sale_items_product_id
  on public.sale_items (product_id);

create index if not exists idx_purchase_items_purchase_id
  on public.purchase_items (purchase_id);

create index if not exists idx_purchase_items_product_id
  on public.purchase_items (product_id);

create index if not exists idx_payments_ref
  on public.payments (ref_type, ref_id, paid_at);

create index if not exists idx_stock_movements_product_created
  on public.stock_movements (product_id, created_at desc);

create index if not exists idx_sales_customer_id
  on public.sales (customer_id);

create index if not exists idx_purchases_supplier_id
  on public.purchases (supplier_id);

create index if not exists idx_products_category_id
  on public.products (category_id);

create index if not exists idx_expenses_category_id
  on public.expenses (category_id);

create index if not exists idx_other_stock_product_id
  on public.other_stock (product_id);

create index if not exists idx_customer_advances_sale_id
  on public.customer_advances (sale_id);
