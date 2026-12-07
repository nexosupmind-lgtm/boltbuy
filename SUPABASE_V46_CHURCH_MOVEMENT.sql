begin;
create table if not exists public.bolt_church_movements (
  client_id uuid primary key references public.bolt_commercial_clients(id) on delete cascade,
  revision integer not null default 0,
  payload jsonb not null
);
alter table public.bolt_church_movements enable row level security;
revoke all on public.bolt_church_movements from public, anon, authenticated;
grant select, update on public.bolt_church_movements to service_role;
insert into public.bolt_church_movements (client_id, payload)
select id, '{"campaigns":[],"booklets":[]}'::jsonb
from public.bolt_commercial_clients
where product = 'church' and slug = 'pibinhumas'
on conflict (client_id) do nothing;
commit;
