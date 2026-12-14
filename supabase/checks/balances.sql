-- Read-only preflight for databases at migration 015 or later. The SQL editor
-- may show all accounts. An empty result means the three balance checks agree.
with docs as (
  select user_id, 'sale' as kind, id, invoice_no as reference, paid_amount - advance_used as expected
  from public.sales where status = 'completed'
  union all
  select user_id, 'purchase', id, ref_no, paid_amount from public.purchases where status = 'completed'
), balances as (
  select d.user_id, d.kind, d.id, d.reference, d.expected, coalesce(sum(p.amount),0) as ledger
  from docs d left join public.payments p on p.user_id = d.user_id and p.ref_type = d.kind and p.ref_id = d.id
  group by d.user_id,d.kind,d.id,d.reference,d.expected
  union all
  select c.user_id,'advance',c.id,c.name,c.advance_balance,
    coalesce(sum(case when a.txn_type in ('deposit','reversal') then a.amount else -a.amount end),0)
  from public.customers c left join public.customer_advances a on a.customer_id = c.id and a.user_id = c.user_id
  group by c.id
)
select *, expected - ledger as difference from balances where expected <> ledger order by user_id,kind,reference;
