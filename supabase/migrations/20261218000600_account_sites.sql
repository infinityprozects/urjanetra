begin;

create table public.account_sites (
    owner_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
    config jsonb not null check (
        jsonb_typeof(config) = 'object'
        and octet_length(config::text) <= 64000
    )
);

alter table public.account_sites enable row level security;
revoke all on table public.account_sites from public, anon, authenticated;
grant select, insert, update on table public.account_sites to authenticated;

create policy "Owners can read their site" on public.account_sites
    for select to authenticated using ((select auth.uid()) = owner_id);
create policy "Owners can create their site" on public.account_sites
    for insert to authenticated with check ((select auth.uid()) = owner_id);
create policy "Owners can update their site" on public.account_sites
    for update to authenticated using ((select auth.uid()) = owner_id)
    with check ((select auth.uid()) = owner_id);

commit;
