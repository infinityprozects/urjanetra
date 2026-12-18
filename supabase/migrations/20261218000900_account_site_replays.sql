begin;

create table public.account_site_replays (
    event_id uuid primary key references public.account_site_load_events(id) on delete cascade,
    comparison jsonb not null check (jsonb_typeof(comparison) = 'object' and octet_length(comparison::text) <= 16000),
    saved_at timestamptz not null default now()
);

alter table public.account_site_replays enable row level security;
revoke all on public.account_site_replays from public, anon, authenticated;
grant select, insert on public.account_site_replays to service_role;

create function private.account_site_replays(selected_event uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
    select coalesce(jsonb_agg(matches.comparison order by matches.saved_at desc, matches.event_id), '[]'::jsonb)
    from (
        select replay.comparison, replay.saved_at, replay.event_id
        from public.account_site_runs as run
        join public.account_site_load_events as event on event.run_id = run.id
        join public.account_site_replays as replay on replay.event_id = event.id
        where run.owner_id = (select auth.uid()) and (selected_event is null or replay.event_id = selected_event)
        order by replay.saved_at desc, replay.event_id limit 30
    ) as matches;
$$;

create function public.account_site_replays(selected_event uuid default null)
returns jsonb
language sql stable security invoker set search_path = ''
as $$
    select private.account_site_replays(selected_event);
$$;

-- Only FastAPI can submit a calculated comparison. The saved event keys the replay and prevents double counting.
create function public.save_account_site_replay(site_owner uuid, target_event uuid, expected_revision integer,
    expected_tariff jsonb, replay_comparison jsonb)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare
    current_config jsonb;
    run public.account_site_runs%rowtype;
begin
    select config into current_config from public.account_sites where owner_id = site_owner for share;
    if not found then
        return 'unavailable';
    end if;

    select * into run from public.account_site_runs where owner_id = site_owner for update;
    if not found or not exists (
        select 1 from public.account_site_load_events where id = target_event and run_id = run.id
    ) then
        return 'unavailable';
    end if;
    if exists (select 1 from public.account_site_replays where event_id = target_event) then
        return 'saved';
    end if;
    if run.revision is distinct from expected_revision
        or nullif(current_config->'tariff', 'null'::jsonb) is distinct from expected_tariff then
        return 'stale';
    end if;

    insert into public.account_site_replays (event_id, comparison)
    values (target_event, replay_comparison);
    return 'saved';
end;
$$;

revoke all on function private.account_site_replays(uuid) from public, anon, authenticated;
revoke all on function public.account_site_replays(uuid) from public, anon, authenticated;
grant execute on function private.account_site_replays(uuid) to authenticated;
grant execute on function public.account_site_replays(uuid) to authenticated;
revoke all on function public.save_account_site_replay(uuid, uuid, integer, jsonb, jsonb)
    from public, anon, authenticated;
grant execute on function public.save_account_site_replay(uuid, uuid, integer, jsonb, jsonb) to service_role;

commit;
