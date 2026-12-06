create function best_selling(p_limit int default 5)
returns table (product_id uuid, name text, qty numeric, revenue numeric) language sql stable as $$
  select p.id, p.name, sum(si.quantity), sum(si.line_total)
  from sale_items si join sales s on s.id = si.sale_id and s.status = 'completed'
  join products p on p.id = si.product_id group by p.id, p.name order by 3 desc limit p_limit $$;

create function profit_report(p_from date, p_to date, p_tz text default 'UTC') returns jsonb language sql stable as $$
  with s as (select * from sales where status = 'completed' and (sale_date at time zone p_tz)::date between p_from and p_to),
  e as (select ex.amount, c.name as cname, coalesce(c.type, 'other') as ctype
        from expenses ex left join expense_categories c on c.id = ex.category_id
        where ex.status = 'active' and ex.expense_date between p_from and p_to),
  months as (select generate_series(date_trunc('month', p_to::timestamp) - interval '5 months',
                                    date_trunc('month', p_to::timestamp), interval '1 month') as m)
  select jsonb_build_object(
    'revenue', coalesce((select sum(subtotal) from s), 0),
    'discounts', coalesce((select sum(discount) from s), 0),
    'returns', coalesce((select sum(amount) from returns r where r.ref_type = 'sale' and r.created_at::date between p_from and p_to), 0),
    'cogs', coalesce((select sum(si.quantity * si.cost_price) from sale_items si join s on s.id = si.sale_id), 0),
    'operating_expenses', coalesce((select sum(amount) from e where ctype = 'operating'), 0),
    'other_expenses', coalesce((select sum(amount) from e where ctype <> 'operating'), 0),
    'categories', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(cname, 'Uncategorized'), 'type', ctype, 'total', t) order by t desc)
                            from (select cname, ctype, sum(amount) as t from e group by cname, ctype) x), '[]'::jsonb),
    'trend', (select jsonb_agg(jsonb_build_object('month', to_char(m, 'Mon'), 'revenue', rev, 'expenses', expn, 'profit', rev - cg - expn) order by m)
              from (select m,
                coalesce((select sum(s2.subtotal - s2.discount) from sales s2 where s2.status = 'completed'
                          and date_trunc('month', s2.sale_date at time zone p_tz) = m), 0) as rev,
                coalesce((select sum(si.quantity * si.cost_price) from sale_items si join sales s3 on s3.id = si.sale_id
                          where s3.status = 'completed' and date_trunc('month', s3.sale_date at time zone p_tz) = m), 0) as cg,
                coalesce((select sum(x.amount) from expenses x where x.status = 'active'
                          and date_trunc('month', x.expense_date::timestamp) = m), 0) as expn
              from months) q)
  );
$$;
