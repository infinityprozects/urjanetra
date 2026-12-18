begin;

create table public.account_site_load_events (
    id uuid primary key default gen_random_uuid(),
    run_id uuid not null references public.account_site_runs(id) on delete cascade,
    room_id uuid not null,
    starts_at timestamptz not null,
    ends_at timestamptz not null,
    extra_kw double precision not null check (extra_kw between 1 and 2000),
    created_revision integer not null check (created_revision > 0),
    meter_context jsonb not null,
    check (ends_at = starts_at + interval '30 minutes'),
    unique (run_id, created_revision)
);

create index account_site_load_events_recent on public.account_site_load_events (run_id, starts_at desc);
alter table public.account_site_load_events enable row level security;
revoke all on public.account_site_load_events from public, anon, authenticated;

create function private.account_site_activity(run_action text, expected_revision integer, requested_speed integer,
    selected_event uuid)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
    caller uuid := auth.uid();
    result jsonb;
    target_run_id uuid;
    run_revision integer;
    day_start timestamptz;
    events jsonb;
begin
    result := private.account_site_run(run_action, expected_revision, requested_speed);
    if result->>'status' is distinct from 'ok' then
        return result;
    end if;

    target_run_id := (result->>'id')::uuid;
    run_revision := (result->>'revision')::integer;
    day_start := date_trunc('day', (result->>'virtual_ts')::timestamptz, 'Asia/Kolkata');
    with recent as (
        select event.id from public.account_site_load_events as event
        where event.run_id = target_run_id and event.created_revision <= run_revision
        order by event.starts_at desc, event.created_revision desc limit 30
    )
    select coalesce(jsonb_agg(to_jsonb(event) order by event.starts_at desc, event.created_revision desc), '[]'::jsonb)
    into events
    from public.account_site_load_events as event
    where event.run_id = target_run_id and event.created_revision <= run_revision
        and (event.ends_at > day_start or event.id = selected_event or event.id in (select recent.id from recent));
    return result || jsonb_build_object('owner_id', caller, 'events', events);
end;
$$;

create function public.account_site_activity(run_action text, expected_revision integer default null,
    requested_speed integer default null, selected_event uuid default null)
returns jsonb language sql security invoker set search_path = ''
as $$
    select private.account_site_activity(run_action, expected_revision, requested_speed, selected_event);
$$;

-- FastAPI validates the authenticated owner's saved room and computes the next off-hours window.
-- The service-only write checks that the configuration and clock used for that calculation still match.
create function public.schedule_account_site_load(site_owner uuid, expected_revision integer, expected_config jsonb,
    target_room uuid, observed_virtual_time timestamptz, event_start timestamptz, load_kw double precision,
    meter_context jsonb)
returns text language plpgsql security invoker set search_path = ''
as $$
declare
    current_config jsonb;
    run public.account_site_runs%rowtype;
begin
    select config into current_config from public.account_sites where owner_id = site_owner for share;
    if current_config is distinct from expected_config or current_config is null then
        return 'stale';
    end if;

    select * into run from public.account_site_runs where owner_id = site_owner for update;
    if not found or run.revision is distinct from expected_revision then
        return 'stale';
    end if;

    if exists (select 1 from public.account_site_load_events as event
        where event.run_id = run.id and event.room_id = target_room and event.ends_at > observed_virtual_time) then
        return 'already_scheduled';
    end if;

    insert into public.account_site_load_events (run_id, room_id, starts_at, ends_at, extra_kw, created_revision, meter_context)
    values (run.id, target_room, event_start, event_start + interval '30 minutes', load_kw, run.revision + 1, meter_context);
    update public.account_site_runs set revision = revision + 1 where id = run.id;
    return 'scheduled';
end;
$$;

revoke all on function private.account_site_activity(text, integer, integer, uuid) from public, anon, authenticated;
revoke all on function public.account_site_activity(text, integer, integer, uuid) from public, anon, authenticated;
grant execute on function private.account_site_activity(text, integer, integer, uuid) to authenticated;
grant execute on function public.account_site_activity(text, integer, integer, uuid) to authenticated;
revoke all on function public.schedule_account_site_load(uuid, integer, jsonb, uuid, timestamptz, timestamptz, double precision, jsonb)
    from public, anon, authenticated;
grant execute on function public.schedule_account_site_load(uuid, integer, jsonb, uuid, timestamptz, timestamptz, double precision, jsonb)
    to service_role;
grant select, insert on public.account_site_load_events to service_role;
grant select, update (revision) on public.account_site_runs to service_role;
grant select, update (owner_id) on public.account_sites to service_role;

commit;
