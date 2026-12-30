-- Connection test only: one publicly readable row.
-- Approved scope: create todos, insert one row, grant anon select,
-- enable RLS with an anon read policy. Nothing else.

create table public.todos (
  id bigint primary key generated always as identity,
  title text not null,
  created_at timestamptz not null default now()
);

insert into public.todos (title)
values ('Averon Supabase connection test');

grant select on public.todos to anon;

alter table public.todos enable row level security;

create policy "public can read todos"
on public.todos
for select to anon
using (true);
