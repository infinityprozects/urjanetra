begin;

create table public.demo_supply_cuts (
    id uuid primary key default gen_random_uuid(),
    run_id uuid not null references public.demo_runs(id) on delete cascade,
    starts_at timestamptz not null,
    capacity_w integer not null check (capacity_w between 0 and 100000),
    created_revision integer not null check (created_revision > 0),
    unique (run_id, created_revision)
);

alter table public.demo_supply_cuts enable row level security;
revoke all on table public.demo_supply_cuts from public, anon, authenticated;
grant select, insert on table public.demo_supply_cuts to service_role;

create function public.schedule_demo_supply_cut(
    session_digest text,
    expected_revision integer,
    cut_start timestamptz,
    available_w integer
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
    target public.demo_runs;
    cut_id uuid;
begin
    select * into target from public.demo_runs where session_hash = session_digest for update;
    if not found or target.revision <> expected_revision then
        return jsonb_build_object('status', 'stale');
    end if;
    if target.sector <> 'education' then
        return jsonb_build_object('status', 'unsupported');
    end if;
    insert into public.demo_supply_cuts (run_id, starts_at, capacity_w, created_revision)
    values (target.id, cut_start, available_w, target.revision + 1)
    returning id into cut_id;
    update public.demo_runs set revision = target.revision + 1 where id = target.id;
    return jsonb_build_object('status', 'scheduled', 'id', cut_id);
end;
$$;

revoke all on function public.schedule_demo_supply_cut(text, integer, timestamptz, integer) from public, anon, authenticated;
grant execute on function public.schedule_demo_supply_cut(text, integer, timestamptz, integer) to service_role;

commit;
