-- Assertions for the Averon production schema. Run via scripts/test-db.mjs on a scratch
-- PostgreSQL cluster (seed applied first). Any failed assertion aborts with ON_ERROR_STOP.
\set ON_ERROR_STOP on

-- 1. Cash order: server re-prices (client price tampering is ignored), stock deducted once,
--    payment ledger + audit + bartender notification written.
do $$
declare
  v_org uuid := '11111111-1111-1111-1111-111111111111';
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_mojito uuid := '44444444-4444-4444-4444-444444444441';
  v_op uuid := 'c0000000-0000-0000-0000-000000000001';
  v_result jsonb; v_stock int; v_count int;
begin
  -- client sends unitPrice=1 (tamper attempt): RPC must use the DB price of 6000
  v_result := public.create_order(v_cashier, v_op, v_event,
    jsonb_build_array(jsonb_build_object('product_id', v_mojito, 'qty', 2, 'unitPrice', 1)),
    0, null, 'Cash', null, null);
  if (v_result->>'total')::numeric <> 12000 then raise exception 'ASSERT 1a total=% expected 12000', v_result->>'total'; end if;
  if (v_result->>'payment_status') <> 'Completed' then raise exception 'ASSERT 1b payment_status=%', v_result->>'payment_status'; end if;
  if (v_result->>'ticket_code') <> '#AV-1' then raise exception 'ASSERT 1c ticket=%', v_result->>'ticket_code'; end if;
  select stock into v_stock from public.products where id = v_mojito;
  if v_stock <> 48 then raise exception 'ASSERT 1d stock=% expected 48', v_stock; end if;
  select count(*) into v_count from public.payments where client_op_id = v_op and status='Completed' and kind='Sale';
  if v_count <> 1 then raise exception 'ASSERT 1e sale payments=%', v_count; end if;
  select count(*) into v_count from public.audit_logs where action='order.created' and organization_id=v_org;
  if v_count < 1 then raise exception 'ASSERT 1f missing audit order.created'; end if;
  select count(*) into v_count from public.notifications where organization_id=v_org and category='order';
  if v_count < 1 then raise exception 'ASSERT 1g missing bartender notification'; end if;
  raise notice 'PASS 1 cash order repricing/stock/ledger/audit';
end $$;

-- 2. Idempotent replay: same client_op_id returns the same order, no second stock deduction.
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_mojito uuid := '44444444-4444-4444-4444-444444444441';
  v_op uuid := 'c0000000-0000-0000-0000-000000000001';
  v_result jsonb; v_stock int; v_count int;
begin
  v_result := public.create_order(v_cashier, v_op, v_event,
    jsonb_build_array(jsonb_build_object('product_id', v_mojito, 'qty', 2)), 0, null, 'Cash', null, null);
  select stock into v_stock from public.products where id = v_mojito;
  if v_stock <> 48 then raise exception 'ASSERT 2a stock=% expected 48 after replay', v_stock; end if;
  select count(*) into v_count from public.orders where client_op_id = v_op;
  if v_count <> 1 then raise exception 'ASSERT 2b orders=% expected 1', v_count; end if;
  raise notice 'PASS 2 idempotent replay';
end $$;

-- 3. Oversell: quantity above stock is rejected atomically (stock untouched, no order kept).
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_beer uuid := '44444444-4444-4444-4444-444444444442';
  v_stock int; v_orders int;
begin
  begin
    perform public.create_order(v_cashier, gen_random_uuid(), v_event,
      jsonb_build_array(jsonb_build_object('product_id', v_beer, 'qty', 9999)), 0, null, 'Cash', null, null);
    raise exception 'ASSERT 3 oversell order unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%insufficient stock%' then raise; end if;
  end;
  select stock into v_stock from public.products where id = v_beer;
  if v_stock <> 100 then raise exception 'ASSERT 3 stock=% expected 100', v_stock; end if;
  select count(*) into v_orders from public.orders where event_id = v_event;
  if v_orders <> 1 then raise exception 'ASSERT 3 orders=% expected 1 (rejected order rolled back)', v_orders; end if;
  raise notice 'PASS 3 oversell rejected atomically';
end $$;

-- 4. Multi-bar cart rejected (one order per bar; client splits by bar).
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_mojito uuid := '44444444-4444-4444-4444-444444444441';
  v_champagne uuid := '44444444-4444-4444-4444-444444444443';
begin
  begin
    perform public.create_order(v_cashier, gen_random_uuid(), v_event,
      jsonb_build_array(
        jsonb_build_object('product_id', v_mojito, 'qty', 1),
        jsonb_build_object('product_id', v_champagne, 'qty', 1)), 0, null, 'Cash', null, null);
    raise exception 'ASSERT 4 multi-bar order unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%multi-bar%' then raise; end if;
  end;
  raise notice 'PASS 4 multi-bar cart rejected';
end $$;

-- 5. Orange Money: order stays Pending with NO stock deduction until confirmation
--    with a provider reference; bartender cannot confirm; confirm is idempotent.
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_bartender uuid := 'a0000000-0000-0000-0000-000000000004';
  v_beer uuid := '44444444-4444-4444-4444-444444444442';
  v_result jsonb; v_order uuid; v_stock int;
begin
  v_result := public.create_order(v_cashier, gen_random_uuid(), v_event,
    jsonb_build_array(jsonb_build_object('product_id', v_beer, 'qty', 3)), 0, null, 'Orange Money', null, null);
  v_order := (v_result->>'id')::uuid;
  if (v_result->>'payment_status') <> 'Pending' then raise exception 'ASSERT 5a OM order should be Pending, got %', v_result->>'payment_status'; end if;
  select stock into v_stock from public.products where id = v_beer;
  if v_stock <> 100 then raise exception 'ASSERT 5b stock=% expected 100 before OM confirm', v_stock; end if;
  begin
    perform public.confirm_payment(v_bartender, v_order, 'Orange Money', 'OM-TEST-1');
    raise exception 'ASSERT 5c bartender unexpectedly confirmed an OM payment';
  exception when others then
    if sqlerrm not like '%cannot perform this action%' then raise; end if;
  end;
  begin
    perform public.confirm_payment(v_cashier, v_order, 'Orange Money', null);
    raise exception 'ASSERT 5d OM confirm without reference unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%provider reference%' then raise; end if;
  end;
  v_result := public.confirm_payment(v_cashier, v_order, 'Orange Money', 'OM-TEST-1');
  if (v_result->>'payment_status') <> 'Completed' then raise exception 'ASSERT 5e %', v_result->>'payment_status'; end if;
  select stock into v_stock from public.products where id = v_beer;
  if v_stock <> 97 then raise exception 'ASSERT 5f stock=% expected 97', v_stock; end if;
  -- idempotent re-confirm: no double deduction
  v_result := public.confirm_payment(v_cashier, v_order, 'Orange Money', 'OM-TEST-1');
  select stock into v_stock from public.products where id = v_beer;
  if v_stock <> 97 then raise exception 'ASSERT 5g stock=% expected 97 after re-confirm', v_stock; end if;
  raise notice 'PASS 5 Orange Money pending -> confirmed (idempotent)';
end $$;

-- 6. Preparation state machine: claim, bar assignment, ordering, pickup by staff.
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_bartender uuid := 'a0000000-0000-0000-0000-000000000004';
  v_bartender2 uuid := 'a0000000-0000-0000-0000-000000000005';
  v_staff uuid := 'a0000000-0000-0000-0000-000000000006';
  v_mojito uuid := '44444444-4444-4444-4444-444444444441';
  v_result jsonb; v_order uuid; v_handled int;
begin
  v_result := public.create_order(v_cashier, gen_random_uuid(), v_event,
    jsonb_build_array(jsonb_build_object('product_id', v_mojito, 'qty', 1)), 0, null, 'Cash', null, null);
  v_order := (v_result->>'id')::uuid;
  -- bartender assigned to the OTHER bar cannot prep it
  begin
    perform public.prep_transition(v_bartender2, v_order, 'accept');
    raise exception 'ASSERT 6a wrong-bar bartender unexpectedly accepted';
  exception when others then
    if sqlerrm not like '%assigned to another bar%' then raise; end if;
  end;
  -- cannot skip Accepted
  begin
    perform public.prep_transition(v_bartender, v_order, 'prepare');
    raise exception 'ASSERT 6b prepare-from-Pending unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%must be Accepted%' then raise; end if;
  end;
  perform public.prep_transition(v_bartender, v_order, 'accept');
  perform public.prep_transition(v_bartender, v_order, 'prepare');
  perform public.prep_transition(v_bartender, v_order, 'ready');
  select orders_handled into v_handled from public.app_members where id = v_bartender;
  if v_handled < 1 then raise exception 'ASSERT 6c orders_handled=% expected >=1', v_handled; end if;
  begin
    perform public.prep_transition(v_bartender, v_order, 'ready');
    raise exception 'ASSERT 6d second ready unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%must be Preparing%' then raise; end if;
  end;
  v_result := public.ticket_pickup(v_staff, v_order);
  if (v_result->>'fulfillment_status') <> 'Picked Up' then raise exception 'ASSERT 6e %', v_result->>'fulfillment_status'; end if;
  raise notice 'PASS 6 prep state machine + staff pickup';
end $$;

-- 7. Refund: request -> authorize (manager only, not requester cashier) -> stock restored,
--    reversing payment appended, original sale intact.
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_manager uuid := 'a0000000-0000-0000-0000-000000000002';
  v_mojito uuid := '44444444-4444-4444-4444-444444444441';
  v_result jsonb; v_order uuid; v_stock int; v_count int; v_before int;
begin
  select stock into v_before from public.products where id = v_mojito;
  v_result := public.create_order(v_cashier, gen_random_uuid(), v_event,
    jsonb_build_array(jsonb_build_object('product_id', v_mojito, 'qty', 2)), 0, null, 'Cash', null, null);
  v_order := (v_result->>'id')::uuid;
  -- authorize without request must fail
  begin
    perform public.authorize_refund(v_manager, v_order, 'test');
    raise exception 'ASSERT 7a authorize without request unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%must be requested%' then raise; end if;
  end;
  perform public.request_refund(v_cashier, v_order, 'wrong items');
  begin
    perform public.authorize_refund(v_cashier, v_order, 'self-approve');
    raise exception 'ASSERT 7b cashier self-authorize unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%cannot perform this action%' then raise; end if;
  end;
  v_result := public.authorize_refund(v_manager, v_order, 'approved by manager');
  if (v_result->>'payment_status') <> 'Refunded' then raise exception 'ASSERT 7c %', v_result->>'payment_status'; end if;
  select stock into v_stock from public.products where id = v_mojito;
  if v_stock <> v_before then raise exception 'ASSERT 7d stock=% expected % (restored)', v_stock, v_before; end if;
  select count(*) into v_count from public.payments where order_id=v_order and kind='Refund' and status='Completed';
  if v_count <> 1 then raise exception 'ASSERT 7e refund payments=%', v_count; end if;
  select count(*) into v_count from public.payments where order_id=v_order and kind='Sale' and status='Completed';
  if v_count <> 1 then raise exception 'ASSERT 7f original sale must remain Completed, count=%', v_count; end if;
  raise notice 'PASS 7 refund flow restores stock + reversing ledger entry';
end $$;

-- 7b. Wave + MTN Money: cashier-confirmed manual rails (like Orange Money).
--     Pending at creation (no stock deduction), confirmation requires a
--     reference, then stock deducts exactly once. No provider keys involved.
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_beer uuid := '44444444-4444-4444-4444-444444444442';
  v_result jsonb; v_order uuid; v_stock int; v_before int;
begin
  select stock into v_before from public.products where id = v_beer;
  v_result := public.create_order(v_cashier, gen_random_uuid(), v_event,
    jsonb_build_array(jsonb_build_object('product_id', v_beer, 'qty', 2)), 0, null, 'Wave', null, null);
  v_order := (v_result->>'id')::uuid;
  if (v_result->>'payment_status') <> 'Pending' or (v_result->>'payment_method') <> 'Wave' then
    raise exception 'ASSERT 7b1 Wave order result %', v_result;
  end if;
  select stock into v_stock from public.products where id = v_beer;
  if v_stock <> v_before then raise exception 'ASSERT 7b2 stock deducted before Wave confirmation'; end if;
  begin
    perform public.confirm_payment(v_cashier, v_order, 'Wave', null);
    raise exception 'ASSERT 7b3 Wave confirm without reference unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%provider reference%' then raise; end if;
  end;
  v_result := public.confirm_payment(v_cashier, v_order, 'Wave', 'WAVE-TEST-1');
  if (v_result->>'payment_status') <> 'Completed' then raise exception 'ASSERT 7b4 %', v_result->>'payment_status'; end if;
  select stock into v_stock from public.products where id = v_beer;
  if v_stock <> v_before - 2 then raise exception 'ASSERT 7b5 stock=% expected %', v_stock, v_before - 2; end if;
  -- MTN Money rail end-to-end
  v_result := public.create_order(v_cashier, gen_random_uuid(), v_event,
    jsonb_build_array(jsonb_build_object('product_id', v_beer, 'qty', 1)), 0, null, 'MTN Money', 'MTN-TEST-1', null);
  v_order := (v_result->>'id')::uuid;
  if (v_result->>'payment_status') <> 'Pending' or (v_result->>'payment_method') <> 'MTN Money' then
    raise exception 'ASSERT 7b6 MTN order result %', v_result;
  end if;
  v_result := public.confirm_payment(v_cashier, v_order, 'MTN Money', null);
  if (v_result->>'payment_status') <> 'Completed' then raise exception 'ASSERT 7b7 MTN confirm with stored reference failed'; end if;
  select stock into v_stock from public.products where id = v_beer;
  if v_stock <> v_before - 3 then raise exception 'ASSERT 7b8 stock=% expected %', v_stock, v_before - 3; end if;
  raise notice 'PASS 7b Wave + MTN Money cashier-confirmed rails';
end $$;

-- 8. Cash session: unique open per cashier, dual-control cash-out, derived theoretical balance.
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_manager uuid := 'a0000000-0000-0000-0000-000000000002';
  v_mojito uuid := '44444444-4444-4444-4444-444444444441';
  v_session jsonb; v_result jsonb; v_session_id uuid; v_order_total numeric;
begin
  v_session := public.open_cash_session(v_cashier, v_event, 10000);
  v_session_id := (v_session->>'id')::uuid;
  begin
    perform public.open_cash_session(v_cashier, v_event, 5000);
    raise exception 'ASSERT 8a second open session unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%already exists%' then raise; end if;
  end;
  begin
    perform public.record_cash_movement(v_cashier, v_session_id, 'out', 500, 'test', null, gen_random_uuid());
    raise exception 'ASSERT 8b cash-out without approver unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%requires an approver%' then raise; end if;
  end;
  begin
    perform public.record_cash_movement(v_cashier, v_session_id, 'out', 500, 'test', v_cashier, gen_random_uuid());
    raise exception 'ASSERT 8c cash-out self-approval unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%dual control%' then raise; end if;
  end;
  perform public.record_cash_movement(v_cashier, v_session_id, 'out', 500, 'ice purchase', v_manager, gen_random_uuid());
  -- a cash sale inside this session contributes to the theoretical balance
  v_result := public.create_order(v_cashier, gen_random_uuid(), v_event,
    jsonb_build_array(jsonb_build_object('product_id', v_mojito, 'qty', 1)), 0, null, 'Cash', null, v_session_id);
  v_order_total := (v_result->>'total')::numeric;
  -- theoretical = 10000 float - 500 out + 6000 sale = 15500
  v_session := public.close_cash_session(v_cashier, v_session_id, 10000 - 500 + v_order_total, 'balanced');
  if (v_session->>'variance')::numeric <> 0 then
    raise exception 'ASSERT 8d variance=% expected 0 (theoretical mismatch)', v_session->>'variance';
  end if;
  raise notice 'PASS 8 cash session dual-control + derived theoretical balance';
end $$;

-- 9. Stock adjustments: delta applied to CURRENT stock (not stale absolute), requires_owner
--    enforced server-side, rupture flag lifecycle.
do $$
declare
  v_bartender uuid := 'a0000000-0000-0000-0000-000000000004';
  v_manager uuid := 'a0000000-0000-0000-0000-000000000002';
  v_owner uuid := 'a0000000-0000-0000-0000-000000000001';
  v_beer uuid := '44444444-4444-4444-4444-444444444442';
  v_req jsonb; v_req_id uuid; v_before int; v_after int; v_flag boolean;
begin
  select stock into v_before from public.products where id = v_beer;
  v_req := public.report_stock(v_bartender, v_beer, v_before + 20, 'found crate', 'adjustment');
  v_req_id := (v_req->>'id')::uuid;
  if (v_req->>'requires_owner')::boolean is distinct from true then raise exception 'ASSERT 9a requires_owner should be true for delta>=15'; end if;
  begin
    perform public.review_stock_adjustment(v_manager, v_req_id, 'Approved');
    raise exception 'ASSERT 9b manager unexpectedly approved owner-only adjustment';
  exception when others then
    if sqlerrm not like '%requires the owner%' then raise; end if;
  end;
  perform public.review_stock_adjustment(v_owner, v_req_id, 'Approved');
  select stock into v_after from public.products where id = v_beer;
  if v_after <> v_before + 20 then raise exception 'ASSERT 9c stock=% expected %', v_after, v_before + 20; end if;
  -- rupture: flag set immediately; rejecting the request clears it
  v_req := public.report_stock(v_bartender, v_beer, 0, 'keg empty', 'rupture');
  v_req_id := (v_req->>'id')::uuid;
  select is_out_of_stock into v_flag from public.products where id = v_beer;
  if not v_flag then raise exception 'ASSERT 9d rupture should set is_out_of_stock immediately'; end if;
  perform public.review_stock_adjustment(v_manager, v_req_id, 'Rejected');
  select is_out_of_stock into v_flag from public.products where id = v_beer;
  if v_flag then raise exception 'ASSERT 9e rejecting rupture should clear flag'; end if;
  raise notice 'PASS 9 stock adjustment delta/owner-gate/rupture lifecycle';
end $$;

-- 10. Event closure: propose (manager) -> confirm (owner only, no open orders/sessions) -> trading blocked.
do $$
declare
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_manager uuid := 'a0000000-0000-0000-0000-000000000002';
  v_owner uuid := 'a0000000-0000-0000-0000-000000000001';
  v_mojito uuid := '44444444-4444-4444-4444-444444444441';
  v_status text;
begin
  perform public.propose_closure(v_manager, v_event);
  begin
    perform public.confirm_closure(v_manager, v_event);
    raise exception 'ASSERT 10a manager unexpectedly confirmed closure';
  exception when others then
    if sqlerrm not like '%cannot perform this action%' then raise; end if;
  end;
  -- confirm must fail while orders are not picked up / cancelled
  begin
    perform public.confirm_closure(v_owner, v_event);
    raise exception 'ASSERT 10b closure with open orders unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%cannot close:%orders still%' then raise; end if;
  end;
  -- settle: cancel every still-open order
  update public.orders set payment_status='Cancelled', fulfillment_status='Cancelled'
    where event_id = v_event and fulfillment_status not in ('Picked Up','Cancelled');
  perform public.confirm_closure(v_owner, v_event);
  select status::text into v_status from public.events where id = v_event;
  if v_status <> 'Closed' then raise exception 'ASSERT 10c status=%', v_status; end if;
  begin
    perform public.create_order(v_cashier, gen_random_uuid(), v_event,
      jsonb_build_array(jsonb_build_object('product_id', v_mojito, 'qty', 1)), 0, null, 'Cash', null, null);
    raise exception 'ASSERT 10d order on closed event unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%not Active%' then raise; end if;
  end;
  raise notice 'PASS 10 closure guards + closed-event trading block';
end $$;

-- 11. RLS: an authenticated owner of org A cannot see org B events (cross-tenant check).
do $$
declare
  v_owner_auth uuid := 'b0000000-0000-0000-0000-000000000001';
  v_other_org uuid := '11111111-1111-1111-1111-999999999999';
  v_count int;
begin
  update public.app_members set auth_user_id = v_owner_auth
    where id = 'a0000000-0000-0000-0000-000000000001';
  insert into public.organizations(id, name) values (v_other_org, 'Other Org') on conflict do nothing;
  insert into public.events(organization_id, name, status) values (v_other_org, 'Foreign Event', 'Active')
    on conflict do nothing;
  perform set_config('averon.actor_auth_id', v_owner_auth::text, false);
  set local role authenticated;
  select count(*) into v_count from public.events where organization_id = v_other_org;
  if v_count <> 0 then raise exception 'ASSERT 11a cross-tenant read leaked % rows', v_count; end if;
  select count(*) into v_count from public.events where organization_id = '11111111-1111-1111-1111-111111111111';
  if v_count < 1 then raise exception 'ASSERT 11b owner cannot see own org events'; end if;
  reset role;
  raise notice 'PASS 11 RLS cross-tenant isolation';
end $$;

-- 12. P1 identity boundary: ownership transfer, actor mismatch, no global-role fallback, member linking.
do $$
declare
  v_org uuid := '11111111-1111-1111-1111-111111111111';
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_owner uuid := 'a0000000-0000-0000-0000-000000000001';
  v_manager uuid := 'a0000000-0000-0000-0000-000000000002';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_rogue uuid := 'c0000000-0000-0000-0000-000000000099';
  v_cashier_auth uuid := 'b0000000-0000-0000-0000-000000000003';
  v_mojito uuid := '44444444-4444-4444-4444-444444444441';
  v_owner_col uuid; v_role text; v_linked uuid; v_linked2 uuid;
begin
  -- Section 11 leaves a session-level auth setting behind: clear it so the
  -- rogue-fallback check below runs as the service/supersuser identity.
  perform set_config('averon.actor_auth_id', '', false);
  -- ownership column backfilled from oldest owner membership (seed owner)
  select owner_member_id into v_owner_col from public.organizations where id = v_org;
  if v_owner_col is distinct from v_owner then raise exception 'ASSERT 12a owner_member_id=% expected seed owner', v_owner_col; end if;

  -- rogue member: global role=owner but NO memberships must NOT pass role gates (fallback removed)
  insert into public.app_members(id, full_name, email, role) values (v_rogue, 'Rogue Owner', 'rogue@test.invalid', 'owner')
    on conflict (id) do nothing;
  begin
    perform public.create_order(v_rogue, gen_random_uuid(), v_event,
      jsonb_build_array(jsonb_build_object('product_id', v_mojito, 'qty', 1)), 0, null, 'Cash', null, null);
    raise exception 'ASSERT 12b rogue global-owner unexpectedly passed role gate';
  exception when others then
    if sqlerrm not like '%cannot perform this action%' then raise; end if;
  end;

  -- actor mismatch: authenticated session (cashier) claiming another actor id
  update public.app_members set auth_user_id = v_cashier_auth where id = v_cashier;
  perform set_config('averon.actor_auth_id', v_cashier_auth::text, false);
  set local role authenticated;
  begin
    perform public.create_order(v_owner, gen_random_uuid(), v_event,
      jsonb_build_array(jsonb_build_object('product_id', v_mojito, 'qty', 1)), 0, null, 'Cash', null, null);
    raise exception 'ASSERT 12c actor mismatch unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%actor mismatch%' then raise; end if;
  end;
  reset role;
  perform set_config('averon.actor_auth_id', '', false);

  -- ownership transfer: owner -> manager, then non-owner attempt fails, then transfer back
  perform public.transfer_ownership(v_owner, v_org, v_manager);
  select owner_member_id into v_owner_col from public.organizations where id = v_org;
  if v_owner_col is distinct from v_manager then raise exception 'ASSERT 12d owner_member_id=% expected manager after transfer', v_owner_col; end if;
  select role::text into v_role from public.organization_memberships where organization_id = v_org and member_id = v_owner;
  if v_role <> 'manager' then raise exception 'ASSERT 12e previous owner role=% expected manager', v_role; end if;
  select role::text into v_role from public.organization_memberships where organization_id = v_org and member_id = v_manager;
  if v_role <> 'owner' then raise exception 'ASSERT 12f new owner role=% expected owner', v_role; end if;
  begin
    perform public.transfer_ownership(v_cashier, v_org, v_cashier);
    raise exception 'ASSERT 12g non-owner transfer unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%only the current organization owner%' then raise; end if;
  end;
  perform public.transfer_ownership(v_manager, v_org, v_owner);
  select owner_member_id into v_owner_col from public.organizations where id = v_org;
  if v_owner_col is distinct from v_owner then raise exception 'ASSERT 12h transfer-back failed'; end if;

  -- identity linking helper: creates once, idempotent afterwards
  v_linked := public.link_member_for_auth_user('b0000000-0000-0000-0000-000000000077', 'newlink@test.invalid', 'New Link');
  v_linked2 := public.link_member_for_auth_user('b0000000-0000-0000-0000-000000000077', 'newlink@test.invalid', 'New Link');
  if v_linked is null or v_linked2 <> v_linked then raise exception 'ASSERT 12i linking not idempotent'; end if;

  raise notice 'PASS 12 P1 identity boundary (ownership, actor mismatch, no fallback, linking)';
end $$;

-- 13. Event isolation: an event-scoped cashier cannot act in a second event
--     of the same org via the org-role fallback; org owner still can.
do $$
declare
  v_org uuid := '11111111-1111-1111-1111-111111111111';
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_event2 uuid := '22222222-2222-2222-2222-222222222223';
  v_bar2 uuid := '33333333-3333-3333-3333-333333333339';
  v_prod2 uuid := '44444444-4444-4444-4444-444444444449';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_owner uuid := 'a0000000-0000-0000-0000-000000000001';
  v_result jsonb;
begin
  perform set_config('averon.actor_auth_id', '', false);
  insert into public.events(id, organization_id, name, venue, status) values
    (v_event2, v_org, 'Second Event Isolation Test', 'Test Venue', 'Active')
    on conflict (id) do nothing;
  insert into public.bars(id, event_id, organization_id, name) values
    (v_bar2, v_event2, v_org, 'Second Bar') on conflict (id) do nothing;
  insert into public.products(id, bar_id, event_id, organization_id, name, category, price, stock) values
    (v_prod2, v_bar2, v_event2, v_org, 'Isolation Beer', 'Beers & Cider', 1000, 10) on conflict (id) do nothing;
  -- cashier is a member of event 1 only (seed) -> must be rejected in event 2
  begin
    perform public.create_order(v_cashier, gen_random_uuid(), v_event2,
      jsonb_build_array(jsonb_build_object('product_id', v_prod2, 'qty', 1)), 0, null, 'Cash', null, null);
    raise exception 'ASSERT 13a event-scoped cashier unexpectedly traded in another event';
  exception when others then
    if sqlerrm not like '%cannot perform this action%' then raise; end if;
  end;
  -- org owner retains org-wide reach via the owner/manager fallback
  v_result := public.create_order(v_owner, gen_random_uuid(), v_event2,
    jsonb_build_array(jsonb_build_object('product_id', v_prod2, 'qty', 1)), 0, null, 'Cash', null, null);
  if (v_result->>'payment_status') <> 'Completed' then raise exception 'ASSERT 13b owner trade in event 2 failed: %', v_result; end if;
  raise notice 'PASS 13 event isolation (scoped cashier blocked, owner org-wide)';
end $$;

-- 14. Invitations: accept creates memberships once; expired/revoked/mismatched rejected.
do $$
declare
  v_org uuid := '11111111-1111-1111-1111-111111111111';
  v_event uuid := '22222222-2222-2222-2222-222222222222';
  v_owner uuid := 'a0000000-0000-0000-0000-000000000001';
  v_actor uuid; v_result jsonb; v_count int; v_hash text;
begin
  perform set_config('averon.actor_auth_id', '', false);
  select id into v_actor from public.app_members where email = 'newlink@test.invalid';
  if v_actor is null then raise exception 'ASSERT 14 setup: linked test member missing'; end if;
  v_hash := encode(sha256(convert_to('invite-token-14', 'UTF8')), 'hex');
  insert into public.invitations(organization_id, event_id, email, role, token_hash, invited_by, expires_at)
  values (v_org, v_event, 'newlink@test.invalid', 'staff', v_hash, v_owner, now() + interval '7 days')
  on conflict (token_hash) do nothing;

  v_result := public.accept_invitation('invite-token-14', v_actor);
  if (v_result->>'organizationId')::uuid <> v_org then raise exception 'ASSERT 14a bad accept result %', v_result; end if;
  select count(*) into v_count from public.organization_memberships
    where organization_id = v_org and member_id = v_actor and role = 'staff';
  if v_count <> 1 then raise exception 'ASSERT 14b org membership missing'; end if;
  select count(*) into v_count from public.event_memberships
    where event_id = v_event and member_id = v_actor and role = 'staff';
  if v_count <> 1 then raise exception 'ASSERT 14c event membership missing'; end if;

  begin
    perform public.accept_invitation('invite-token-14', v_actor);
    raise exception 'ASSERT 14d second accept unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%already accepted%' then raise; end if;
  end;

  v_hash := encode(sha256(convert_to('invite-expired-14', 'UTF8')), 'hex');
  insert into public.invitations(organization_id, email, role, token_hash, invited_by, expires_at)
  values (v_org, 'newlink@test.invalid', 'staff', v_hash, v_owner, now() - interval '1 day')
  on conflict (token_hash) do nothing;
  begin
    perform public.accept_invitation('invite-expired-14', v_actor);
    raise exception 'ASSERT 14e expired invite unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%expired%' then raise; end if;
  end;

  v_hash := encode(sha256(convert_to('invite-revoked-14', 'UTF8')), 'hex');
  insert into public.invitations(organization_id, email, role, token_hash, invited_by, expires_at, revoked_at)
  values (v_org, 'newlink@test.invalid', 'staff', v_hash, v_owner, now() + interval '7 days', now())
  on conflict (token_hash) do nothing;
  begin
    perform public.accept_invitation('invite-revoked-14', v_actor);
    raise exception 'ASSERT 14f revoked invite unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%revoked%' then raise; end if;
  end;

  v_hash := encode(sha256(convert_to('invite-mismatch-14', 'UTF8')), 'hex');
  insert into public.invitations(organization_id, email, role, token_hash, invited_by, expires_at)
  values (v_org, 'someone-else@test.invalid', 'staff', v_hash, v_owner, now() + interval '7 days')
  on conflict (token_hash) do nothing;
  begin
    perform public.accept_invitation('invite-mismatch-14', v_actor);
    raise exception 'ASSERT 14g email-mismatched invite unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%does not match%' then raise; end if;
  end;
  raise notice 'PASS 14 invitations lifecycle (accept once, expired/revoked/mismatch rejected)';
end $$;

-- 15. Stabilization foundation: atomic org bootstrap, currency defaults,
--     member-escalation guard, onboarding status transitions.
do $$
declare
  v_org uuid := '11111111-1111-1111-1111-111111111111';
  v_owner uuid := 'a0000000-0000-0000-0000-000000000001';
  v_cashier uuid := 'a0000000-0000-0000-0000-000000000003';
  v_new_member uuid := 'c0000000-0000-0000-0000-000000000015';
  v_new_org_id uuid; v_result jsonb; v_status text; v_count int;
  v_event2 uuid := '22222222-2222-2222-2222-222222222223';
  v_prod2 uuid := '44444444-4444-4444-4444-444444444449';
begin
  perform set_config('averon.actor_auth_id', '', false);
  insert into public.app_members(id, full_name, email, role, onboarding_status)
  values (v_new_member, 'Atomic Founder', 'atomic@test.invalid', 'staff', 'pending')
  on conflict (id) do nothing;
  v_result := public.create_organization_atomic(v_new_member, 'Atomic Org', 'Venue', 'SN', 'atomic@test.invalid', '+221770000000');
  v_new_org_id := (v_result->>'id')::uuid;
  if v_new_org_id is null then raise exception 'ASSERT 15a atomic org creation returned no id'; end if;
  select count(*) into v_count from public.organization_memberships
    where organization_id = v_new_org_id and member_id = v_new_member and role = 'owner';
  if v_count <> 1 then raise exception 'ASSERT 15b owner membership missing'; end if;
  select onboarding_status into v_status from public.app_members where id = v_new_member;
  if v_status <> 'in_progress' then raise exception 'ASSERT 15c onboarding_status=% expected in_progress', v_status; end if;
  if (v_result->>'owner_member_id')::uuid <> v_new_member then raise exception 'ASSERT 15d owner_member_id mismatch'; end if;

  -- currency defaults on new orders/payments (event 2 from section 13, owner actor)
  v_result := public.create_order(v_owner, gen_random_uuid(), v_event2,
    jsonb_build_array(jsonb_build_object('product_id', v_prod2, 'qty', 1)), 0, null, 'Cash', null, null);
  if (v_result->>'currency') is distinct from 'XOF' then raise exception 'ASSERT 15e order currency=%', v_result->>'currency'; end if;
  select count(*) into v_count from public.payments p
    join public.orders o on o.id = p.order_id
    where o.id = (v_result->>'id')::uuid and p.kind = 'Sale' and p.currency = 'XOF';
  if v_count <> 1 then raise exception 'ASSERT 15f payment currency missing'; end if;

  -- member guard: cashier (authenticated session) cannot escalate own role via direct update
  perform set_config('averon.actor_auth_id', 'b0000000-0000-0000-0000-000000000003', false);
  set local role authenticated;
  begin
    update public.app_members set role = 'owner' where id = v_cashier;
    raise exception 'ASSERT 15g self role escalation unexpectedly succeeded';
  exception when others then
    if sqlerrm not like '%cannot change your own role%' then raise; end if;
  end;
  reset role;
  perform set_config('averon.actor_auth_id', '', false);
  raise notice 'PASS 15 stabilization foundation (atomic org, currency, guard)';
end $$;

select 'ALL DB ASSERTIONS PASSED' as result;
