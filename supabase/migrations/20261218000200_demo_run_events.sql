create table public.demo_run_events (
    id uuid primary key default gen_random_uuid(),
    run_id uuid not null references public.demo_runs(id) on delete cascade,
    kind text not null check (kind = 'after_hours_load'),
    room_id text not null check (room_id = 'classroom'),
    starts_at timestamptz not null,
    ends_at timestamptz not null check (ends_at > starts_at),
    extra_kw numeric not null check (extra_kw > 0),
    created_revision integer not null check (created_revision > 0),
    unique (run_id, created_revision)
);

alter table public.demo_run_events enable row level security;
revoke all on table public.demo_run_events from public, anon, authenticated;
grant select, insert on table public.demo_run_events to service_role;

create function public.schedule_demo_after_hours_load(
    session_digest text,
    expected_revision integer,
    event_start timestamptz,
    observed_virtual_time timestamptz
)
returns text
language plpgsql
security invoker
set search_path = ''
as $$
declare
    target public.demo_runs;
begin
    select * into target
    from public.demo_runs
    where session_hash = session_digest
    for update;

    if not found or target.revision <> expected_revision then
        return 'stale';
    end if;

    if target.sector <> 'education' then
        return 'unsupported';
    end if;

    if exists (
        select 1 from public.demo_run_events
        where run_id = target.id and ends_at > observed_virtual_time
    ) then
        return 'already_scheduled';
    end if;

    insert into public.demo_run_events
        (run_id, kind, room_id, starts_at, ends_at, extra_kw, created_revision)
    values
        (target.id, 'after_hours_load', 'classroom', event_start, event_start + interval '30 minutes', 4, target.revision + 1);

    update public.demo_runs set revision = target.revision + 1 where id = target.id;
    return 'scheduled';
end;
$$;

revoke all on function public.schedule_demo_after_hours_load(text, integer, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.schedule_demo_after_hours_load(text, integer, timestamptz, timestamptz) to service_role;
