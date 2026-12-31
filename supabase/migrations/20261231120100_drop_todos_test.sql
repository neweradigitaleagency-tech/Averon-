-- The original scaffold migration created a world-readable test table.
-- Production must not carry it (verified live at audit time: anon read returned rows).
drop table if exists public.todos;
