-- Add Wave and MTN Money as manual, cashier-confirmed payment rails.
-- No provider integration yet: like Orange Money today, the cashier confirms
-- payment in the POS (with the provider reference they were shown); the app
-- never decides by itself. The OM callback endpoint stays disabled until a
-- real provider signature is configured (P6) — no provider keys needed now.
-- NOTE: ALTER TYPE ... ADD VALUE cannot run inside a transaction block. If
-- `supabase db push` complains about that, run the two ALTER TYPE statements
-- below alone in the SQL editor first, then re-run db push for the rest.

alter type public.payment_method add value if not exists 'Wave';
alter type public.payment_method add value if not exists 'MTN Money';

-- create_order: accept the new rails; non-cash rails stay Pending until the
-- cashier confirms (stock is deducted at confirmation, same as Orange Money).
-- The p_om_reference parameter is retained as the generic provider-reference
-- carrier (stored in orders.om_reference for every non-cash rail).
create or replace function public.create_order(
  p_actor_id uuid, p_client_op_id uuid, p_event_id uuid, p_items jsonb,
  p_discount_amount numeric default 0, p_discount_reason text default null,
  p_payment_method text default 'Cash', p_om_reference text default null,
  p_cash_session_id uuid default null, p_offline_created boolean default false)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_event record; v_item jsonb; v_product record; v_bar_id uuid; v_subtotal numeric := 0;
  v_order_id uuid; v_ticket_no int; v_total numeric; v_actor_name text;
begin
  if p_client_op_id is not null then
    select id into v_order_id from public.orders where client_op_id = p_client_op_id;
    if v_order_id is not null then return public.averon_order_json(v_order_id); end if;
  end if;
  perform public.averon_require_role(p_event_id, p_actor_id, array['cashier','owner']);
  select * into v_event from public.events where id = p_event_id for update;
  if v_event is null then raise exception 'event not found' using errcode='22023'; end if;
  if v_event.status <> 'Active' then raise exception 'event % is not Active (status %)', p_event_id, v_event.status using errcode='22023'; end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'order must contain at least one item' using errcode='22023';
  end if;
  if p_payment_method not in ('Cash','Orange Money','Wave','MTN Money') then raise exception 'unsupported payment method %', p_payment_method using errcode='22023'; end if;

  for v_item in select value from jsonb_array_elements(p_items) order by (value->>'productId'), (value->>'product_id') loop
    if coalesce((v_item->>'qty')::int, 0) <= 0 then raise exception 'invalid quantity' using errcode='22023'; end if;
    select * into v_product from public.products
      where id = coalesce((v_item->>'product_id')::uuid, (v_item->>'productId')::uuid) for update;
    if v_product is null then raise exception 'product not found: %', coalesce(v_item->>'product_id', v_item->>'productId') using errcode='22023'; end if;
    if v_product.event_id <> p_event_id or not v_product.is_active then raise exception 'product % is not sellable in this event', v_product.id using errcode='22023'; end if;
    if v_bar_id is null then v_bar_id := v_product.bar_id;
    elsif v_bar_id <> v_product.bar_id then raise exception 'multi-bar carts are not supported: create one order per bar' using errcode='22023'; end if;
    v_subtotal := v_subtotal + v_product.price * (v_item->>'qty')::int;
  end loop;

  if coalesce(p_discount_amount,0) < 0 or p_discount_amount > v_subtotal then
    raise exception 'discount % out of range (subtotal %)', p_discount_amount, v_subtotal using errcode='22023';
  end if;
  if p_discount_amount > 0 and coalesce(btrim(p_discount_reason),'') = '' then
    raise exception 'discount requires a reason' using errcode='22023';
  end if;
  v_total := v_subtotal - coalesce(p_discount_amount,0);

  insert into public.ticket_counters(event_id, next_number) values (p_event_id, 2)
    on conflict (event_id) do update set next_number = public.ticket_counters.next_number + 1
    returning next_number - 1 into v_ticket_no;

  if p_payment_method = 'Cash' and p_cash_session_id is not null then
    if not exists (select 1 from public.cash_register_sessions s
      where s.id = p_cash_session_id and s.status = 'open' and s.event_id = p_event_id and s.cashier_id = p_actor_id) then
      raise exception 'cash session is not open for this cashier/event' using errcode='22023';
    end if;
  end if;

  insert into public.orders(organization_id, event_id, bar_id, cashier_id, session_id, client_op_id,
      reference, ticket_code, subtotal, discount_amount, discount_reason, total,
      payment_method, payment_status, om_reference, offline_created)
  values (v_event.organization_id, p_event_id, v_bar_id, p_actor_id,
      case when p_payment_method = 'Cash' then p_cash_session_id end,
      p_client_op_id,
      'TX-' || nextval('public.averon_tx_seq'),
      '#AV-' || v_ticket_no,
      v_subtotal, coalesce(p_discount_amount,0), nullif(p_discount_reason,''), v_total,
      p_payment_method::payment_method,
      case when p_payment_method = 'Cash' then 'Completed'::payment_status else 'Pending'::payment_status end,
      nullif(p_om_reference,''), coalesce(p_offline_created,false))
  returning id into v_order_id;

  for v_item in select value from jsonb_array_elements(p_items) loop
    select * into v_product from public.products where id = coalesce((v_item->>'product_id')::uuid, (v_item->>'productId')::uuid);
    insert into public.order_items(order_id, product_id, name, unit_price, qty, line_total)
    values (v_order_id, v_product.id, v_product.name, v_product.price, (v_item->>'qty')::int, v_product.price * (v_item->>'qty')::int);
  end loop;

  if p_payment_method = 'Cash' then
    perform public.averon_deduct_stock(v_order_id, p_actor_id, 'sale');
    insert into public.payments(order_id, organization_id, event_id, kind, method, amount, status, actor_id, client_op_id)
    values (v_order_id, v_event.organization_id, p_event_id, 'Sale', 'Cash', v_total, 'Completed', p_actor_id, p_client_op_id);
  else
    insert into public.payments(order_id, organization_id, event_id, kind, method, amount, status, provider_reference, actor_id)
    values (v_order_id, v_event.organization_id, p_event_id, 'Sale', p_payment_method::payment_method, v_total, 'Pending', nullif(p_om_reference,''), p_actor_id);
  end if;

  select full_name into v_actor_name from public.app_members where id = p_actor_id;
  perform public.averon_audit(v_event.organization_id, p_event_id, p_actor_id, 'order.created', 'order',
    'order', v_order_id::text, format('%s created order %s total %s (%s)', coalesce(v_actor_name,'Cashier'), '#AV-' || v_ticket_no, v_total, p_payment_method));
  perform public.averon_notify(v_event.organization_id, p_event_id, 'New Incoming Order #' || v_ticket_no,
    format('Total %s via %s sent to bar.', v_total, p_payment_method), 'order', 'info',
    array['bartender'], '{}', 'order', v_order_id::text, 'queue');
  return public.averon_order_json(v_order_id);
end $$;

-- confirm_payment: cashier confirms any non-cash rail (Orange Money, Wave,
-- MTN Money) with the provider reference shown to them. The app never marks
-- these paid by itself; stock deducts only at this confirmation.
create or replace function public.confirm_payment(
  p_actor_id uuid, p_order_id uuid, p_method text default null, p_reference text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare v_order record;
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if v_order is null then raise exception 'order not found' using errcode='22023'; end if;
  if v_order.payment_status = 'Completed' then return public.averon_order_json(p_order_id); end if;
  if v_order.payment_status in ('Refunded','Cancelled') then raise exception 'order is % and cannot be paid', v_order.payment_status using errcode='22023'; end if;
  perform public.averon_require_role(v_order.event_id, p_actor_id, array['cashier','owner']);
  if p_method is not null and p_method not in ('Cash','Orange Money','Wave','MTN Money') then raise exception 'unsupported payment method %', p_method using errcode='22023'; end if;
  if coalesce(p_method, v_order.payment_method::text) <> 'Cash' and coalesce(nullif(p_reference,''), v_order.om_reference, '') = '' then
    raise exception 'non-cash confirmation requires a provider reference' using errcode='22023';
  end if;
  perform public.averon_deduct_stock(p_order_id, p_actor_id, 'sale');
  if exists (select 1 from public.payments where order_id = p_order_id and kind='Sale' and status='Pending') then
    update public.payments set status='Completed', method=coalesce(p_method::payment_method, method),
      provider_reference=coalesce(nullif(p_reference,''), provider_reference), actor_id=p_actor_id
      where order_id = p_order_id and kind='Sale' and status='Pending';
  else
    insert into public.payments(order_id, organization_id, event_id, kind, method, amount, status, provider_reference, actor_id)
    values (p_order_id, v_order.organization_id, v_order.event_id, 'Sale',
      coalesce(p_method::payment_method, v_order.payment_method), v_order.total, 'Completed', nullif(p_reference,''), p_actor_id);
  end if;
  update public.orders set payment_status='Completed', payment_method=coalesce(p_method::payment_method, payment_method),
    om_reference=coalesce(nullif(p_reference,''), om_reference) where id = p_order_id;
  perform public.averon_audit(v_order.organization_id, v_order.event_id, p_actor_id, 'payment.completed', 'payment',
    'payment', p_order_id::text, format('Payment confirmed for %s (%s)', v_order.ticket_code, coalesce(p_method, v_order.payment_method::text)));
  return public.averon_order_json(p_order_id);
end $$;
