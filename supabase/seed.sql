-- Averon demo seed (local development / supabase db reset). NEVER required in production:
-- a fresh production database starts empty and the first organization is created via the app.
-- Fixed UUIDs keep tests and local fixtures deterministic.

insert into public.organizations(id, name) values
  ('11111111-1111-1111-1111-111111111111', 'Averon Events Dakar (Démo)')
on conflict (id) do nothing;

insert into public.app_members(id, email, full_name, phone, role, duty_status) values
  ('a0000000-0000-0000-0000-000000000001', 'owner@averon.demo',   'Moussa Kane',    '+221 77 205 88 04', 'owner',     'On Duty'),
  ('a0000000-0000-0000-0000-000000000002', 'manager@averon.demo', 'Fatou Ndiaye',   '+221 77 410 22 10', 'manager',   'On Duty'),
  ('a0000000-0000-0000-0000-000000000003', 'cashier@averon.demo', 'Amadou Diallo',  '+221 77 555 01 03', 'cashier',   'On Duty'),
  ('a0000000-0000-0000-0000-000000000004', 'bartender@averon.demo','Karim Sy',       '+221 77 555 01 04', 'bartender', 'On Duty'),
  ('a0000000-0000-0000-0000-000000000005', 'bartender2@averon.demo','Aïcha Ba',      '+221 77 555 01 05', 'bartender', 'On Duty'),
  ('a0000000-0000-0000-0000-000000000006', 'staff@averon.demo',   'Cheikh Fall',    '+221 77 555 01 06', 'staff',     'On Duty')
on conflict (id) do nothing;

insert into public.organization_memberships(member_id, organization_id, role)
values
  ('a0000000-0000-0000-0000-000000000001','11111111-1111-1111-1111-111111111111','owner'),
  ('a0000000-0000-0000-0000-000000000002','11111111-1111-1111-1111-111111111111','manager'),
  ('a0000000-0000-0000-0000-000000000003','11111111-1111-1111-1111-111111111111','cashier'),
  ('a0000000-0000-0000-0000-000000000004','11111111-1111-1111-1111-111111111111','bartender'),
  ('a0000000-0000-0000-0000-000000000005','11111111-1111-1111-1111-111111111111','bartender'),
  ('a0000000-0000-0000-0000-000000000006','11111111-1111-1111-1111-111111111111','staff')
on conflict do nothing;

update public.organizations
set owner_member_id = 'a0000000-0000-0000-0000-000000000001'
where id = '11111111-1111-1111-1111-111111111111';

insert into public.events(id, organization_id, name, venue, date_label, status, target_revenue, description)
values ('22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111',
  'AfroNation Night — Main Arena (Démo)', 'Dakar Arena', 'Démo', 'Active', 4500000,
  'Demo event seeded by supabase/seed.sql — local development only.')
on conflict (id) do nothing;

insert into public.bars(id, event_id, organization_id, name, zone, status, capacity_per_hour) values
  ('33333333-3333-3333-3333-333333333331','22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Main Stage Bar','Main Stage','Active',120),
  ('33333333-3333-3333-3333-333333333332','22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','VIP Lounge Bar','Mezzanine West (VIP)','Active',60)
on conflict (id) do nothing;

insert into public.event_memberships(event_id, member_id, role, assigned_bar_id) values
  ('22222222-2222-2222-2222-222222222222','a0000000-0000-0000-0000-000000000001','owner',null),
  ('22222222-2222-2222-2222-222222222222','a0000000-0000-0000-0000-000000000002','manager',null),
  ('22222222-2222-2222-2222-222222222222','a0000000-0000-0000-0000-000000000003','cashier',null),
  ('22222222-2222-2222-2222-222222222222','a0000000-0000-0000-0000-000000000004','bartender','33333333-3333-3333-3333-333333333331'),
  ('22222222-2222-2222-2222-222222222222','a0000000-0000-0000-0000-000000000005','bartender','33333333-3333-3333-3333-333333333332'),
  ('22222222-2222-2222-2222-222222222222','a0000000-0000-0000-0000-000000000006','staff',null)
on conflict do nothing;

insert into public.products(id, bar_id, event_id, organization_id, name, category, price, stock, low_stock_threshold, image_url) values
  ('44444444-4444-4444-4444-444444444441','33333333-3333-3333-3333-333333333331','22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Mojito Impérial','Cocktails',6000,50,10,'/images/mojito.jpg'),
  ('44444444-4444-4444-4444-444444444442','33333333-3333-3333-3333-333333333331','22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Draft Beer 50cl','Beers & Cider',2500,100,20,'/images/beer.jpg'),
  ('44444444-4444-4444-4444-444444444443','33333333-3333-3333-3333-333333333332','22222222-2222-2222-2222-222222222222','11111111-1111-1111-1111-111111111111','Champagne Bottle','Spirits & Bottles',45000,10,2,'/images/champagne.jpg')
on conflict (id) do nothing;

insert into public.ticket_counters(event_id, next_number) values ('22222222-2222-2222-2222-222222222222',1)
on conflict (event_id) do nothing;
