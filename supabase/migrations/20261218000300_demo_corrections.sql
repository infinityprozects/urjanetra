begin;

alter table public.demo_run_events add constraint demo_run_events_run_and_id_key unique (run_id, id);

create table public.demo_corrections (
    id uuid primary key default gen_random_uuid(),
    run_id uuid not null references public.demo_runs(id) on delete cascade,
    event_id uuid not null,
    starts_at timestamptz not null,
    ends_at timestamptz not null check (ends_at = starts_at + interval '15 minutes'),
    rate_inr_per_kwh numeric not null check (rate_inr_per_kwh >= 0),
    created_at timestamptz not null default now(),
    unique (run_id, event_id),
    foreign key (run_id, event_id) references public.demo_run_events(run_id, id) on delete cascade
);

alter table public.demo_corrections enable row level security;
revoke all on table public.demo_corrections from public, anon, authenticated;
grant select, insert on table public.demo_corrections to service_role;

create function public.apply_demo_correction(
    session_digest text,
    expected_revision integer,
    window_start timestamptz,
    demo_rate numeric
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    target public.demo_runs;
    source_event uuid;
    correction_id uuid;
    window_end timestamptz := window_start + interval '15 minutes';
begin
    select * into target
    from public.demo_runs
    where session_hash = session_digest
    for update;

    if not found or target.revision <> expected_revision then
        return jsonb_build_object('status', 'stale');
    end if;

    select id into source_event
    from public.demo_run_events
    where run_id = target.id
      and kind = 'after_hours_load'
      and room_id = 'classroom'
      and starts_at <= window_start
      and ends_at >= window_end;

    if not found then
        return jsonb_build_object('status', 'unavailable');
    end if;

    select id into correction_id from public.demo_corrections
    where run_id = target.id and event_id = source_event;
    if found then
        return jsonb_build_object('status', 'applied', 'id', correction_id);
    end if;

    insert into public.demo_corrections (run_id, event_id, starts_at, ends_at, rate_inr_per_kwh)
    values (target.id, source_event, window_start, window_end, demo_rate)
    returning id into correction_id;

    update public.demo_runs set revision = target.revision + 1 where id = target.id;
    return jsonb_build_object('status', 'applied', 'id', correction_id);
end;
$$;

revoke all on function public.apply_demo_correction(text, integer, timestamptz, numeric) from public, anon, authenticated;
grant execute on function public.apply_demo_correction(text, integer, timestamptz, numeric) to service_role;

commit;
