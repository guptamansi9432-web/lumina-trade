-- Partial returns revise the original document. Profit uses its remaining
-- lines only. Never subtract the same return through the legacy returns table.
alter table public.payments add column is_refund boolean not null default false;

create function public.partial_return(p_kind text, p_doc uuid, p_version int, p_line uuid,
  p_qty numeric, p_settlement text, p_refund_method payment_method default null,
  p_reason text default null, p_preview boolean default true)
returns jsonb language plpgsql set search_path=public as $$
declare
  doc record;
  lines jsonb;
  sub numeric;
  disc numeric;
  tax numeric;
  new_total numeric;
  reduction numeric;
  due numeric;
  credit numeric;
  refund numeric;
  restored numeric;
  result jsonb;
begin
  if p_settlement is null or p_settlement not in ('balance','refund','balance_first','advance_first') then
    raise exception 'Choose how to settle this return';
  end if;
  if p_qty is null or p_qty<=0 or p_qty<>round(p_qty,3) then raise exception 'Enter a positive quantity with up to three decimals'; end if;
  if p_kind='sale' then
    select s.version,s.customer_id party,s.subtotal,s.discount,s.tax,s.total,s.paid_amount,s.payment_method,
      s.advance_used,s.advance_added,0::numeric charges,s.notes,i.quantity,i.product_id,i.unit_price
      into doc from sales s join sale_items i on i.sale_id=s.id
      where s.id=p_doc and i.id=p_line and s.user_id=auth.uid() and s.status='completed' for update of s;
  elsif p_kind='purchase' then
    select s.version,s.supplier_id party,s.subtotal,s.discount,s.tax,s.total,s.paid_amount,s.payment_method,
      0::numeric advance_used,0::numeric advance_added,s.additional_charges charges,s.notes,i.quantity,i.product_id,i.unit_price
      into doc from purchases s join purchase_items i on i.purchase_id=s.id
      where s.id=p_doc and i.id=p_line and s.user_id=auth.uid() and s.status='completed' for update of s;
  else raise exception 'Invalid document'; end if;
  if not found or doc.version is distinct from p_version then raise exception 'Reload this document before returning items'; end if;
  if p_qty>doc.quantity then raise exception 'Quantity exceeds the remaining line'; end if;
  with items as (
    select id,product_id,quantity,unit_price from sale_items where p_kind='sale' and sale_id=p_doc
    union all select id,product_id,quantity,unit_price from purchase_items where p_kind='purchase' and purchase_id=p_doc
  ), kept as (
    select product_id,quantity-case when id=p_line then p_qty else 0 end quantity,unit_price from items
  ) select jsonb_agg(to_jsonb(k)),round(sum(quantity*unit_price),2) into lines,sub from kept k where quantity>0;
  if lines is null then raise exception 'Use cancellation to reverse the entire document'; end if;
  disc := coalesce(round(doc.discount*sub/nullif(doc.subtotal,0),2),0);
  tax := coalesce(round(doc.tax*sub/nullif(doc.subtotal,0),2),0);
  new_total := sub-disc+tax+doc.charges;
  reduction := doc.total-new_total;
  if reduction<0 then raise exception 'Check the original invoice totals'; end if;
  due := doc.total-doc.paid_amount;
  credit := case when p_settlement in ('balance','balance_first') then least(due,reduction) else 0 end;
  if p_settlement='balance' and credit<>reduction then raise exception 'Return exceeds the outstanding balance. Choose another settlement.'; end if;
  restored := case when p_settlement='advance_first' then least(doc.advance_used,reduction)
    when p_settlement='balance_first' then greatest(0,reduction-credit-(doc.paid_amount-doc.advance_used)) else 0 end;
  refund := reduction-credit-restored;
  if refund>doc.paid_amount-doc.advance_used then raise exception 'Refund exceeds payments received. Reduce outstanding first or restore advance.'; end if;
  result := jsonb_build_object('product_id',doc.product_id,'quantity',p_qty,'unit_price',doc.unit_price,
    'settlement',p_settlement,'balance_reduction',credit,'refund',refund,'advance_restored',restored,
    'old_total',doc.total,'new_total',new_total,'outstanding',due-credit,'method',p_refund_method,'reason',trim(p_reason));
  if p_preview is not false then return result; end if;
  if nullif(trim(p_reason),'') is null then raise exception 'A return reason is required'; end if;
  if refund>0 then
    if p_refund_method is null then raise exception 'Select the refund method'; end if;
    insert into payments(ref_type,ref_id,amount,method,is_correction,is_refund)
      values(p_kind,p_doc,-refund,p_refund_method,true,true);
  end if;
  if p_kind='sale' then
    perform update_sale(p_doc,doc.party,lines,disc,tax,doc.payment_method,
      doc.paid_amount-doc.advance_used-refund,doc.notes,p_advance_used=>doc.advance_used-restored,
      p_advance_added=>doc.advance_added,p_version=>p_version);
  else
    perform update_purchase(p_doc,doc.party,lines,disc,doc.charges,tax,doc.payment_method,
      doc.paid_amount-refund,doc.notes,p_version=>p_version);
  end if;
  insert into audit_logs(action,entity,entity_id,details) values('partial_return',p_kind,p_doc,result);
  return result;
end;
$$;
grant execute on function public.partial_return(text,uuid,int,uuid,numeric,text,payment_method,text,boolean) to authenticated;
notify pgrst,'reload schema';
