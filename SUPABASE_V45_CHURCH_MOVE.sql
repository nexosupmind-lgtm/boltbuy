begin;

create table if not exists public.bolt_church_moves (
  client_id uuid primary key references public.bolt_commercial_clients(id) on delete cascade,
  revision integer not null default 0,
  payload jsonb not null
);

alter table public.bolt_church_moves enable row level security;
revoke all on public.bolt_church_moves from public, anon, authenticated;
grant select, update on public.bolt_church_moves to service_role;

insert into public.bolt_church_moves (client_id, payload)
select id, '{"groups":[],"items":[],"history":[]}'::jsonb
from public.bolt_commercial_clients
where product = 'church' and slug = 'pibinhumas'
on conflict (client_id) do nothing;

create or replace function public.bolt_church_move_account(account_email text)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select id from auth.users
  where lower(email) = lower(account_email)
    and email_confirmed_at is not null and deleted_at is null
  limit 1;
$$;

revoke all on function public.bolt_church_move_account(text) from public, anon, authenticated;
grant execute on function public.bolt_church_move_account(text) to service_role;

commit;
