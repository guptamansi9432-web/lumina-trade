-- Enforce case-insensitive unique category names per user
create unique index if not exists categories_user_name_ci_uq
  on public.categories (user_id, lower(name));
