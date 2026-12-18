begin;

create table public.account_site_runs (
    owner_id uuid primary key references public.account_sites(owner_id) on delete cascade,
    id uuid not null unique default gen_random_uuid(),
    real_anchor timestamptz not null,
    virtual_anchor timestamptz not null,
    revision integer not null default 0 check (revision >= 0),
    speed integer not null default 1 check (speed in (1, 10, 60, 1440)),
    running boolean not null default true
);

alter table public.account_site_runs enable row level security;
revoke all on public.account_site_runs from public, anon, authenticated;

create schema if not exists private;
grant usage on schema private to authenticated;

create function private.account_site_run(run_action text, expected_revision integer, requested_speed integer)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
    caller uuid := auth.uid();
    site_config jsonb;
    run public.account_site_runs%rowtype;
    server_now timestamptz;
    virtual_now timestamptz;
begin
    if caller is null then
        return jsonb_build_object('status', 'unauthorized');
    end if;
    if run_action is null or run_action not in ('read', 'pause', 'resume', 'speed')
        or (run_action = 'read' and expected_revision is not null)
        or (run_action <> 'read' and (expected_revision is null or expected_revision < 0))
        or (run_action = 'speed' and (requested_speed is null or requested_speed not in (1, 10, 60, 1440)))
        or (run_action <> 'speed' and requested_speed is not null) then
        return jsonb_build_object('status', 'invalid');
    end if;

    select config into site_config from public.account_sites where owner_id = caller;
    if not found then
        return jsonb_build_object('status', 'no_site');
    end if;

    server_now := clock_timestamp();
    if run_action = 'read' then
        select * into run from public.account_site_runs where owner_id = caller;
        if not found then
            insert into public.account_site_runs (owner_id, real_anchor, virtual_anchor)
            values (caller, server_now, server_now) on conflict (owner_id) do nothing;
            select * into run from public.account_site_runs where owner_id = caller;
        end if;
    else
        update public.account_site_runs as existing
        set virtual_anchor = case when existing.running then existing.virtual_anchor
                + greatest(server_now - existing.real_anchor, interval '0') * existing.speed
                else existing.virtual_anchor end,
            real_anchor = greatest(server_now, existing.real_anchor),
            speed = coalesce(requested_speed, existing.speed),
            running = case run_action when 'pause' then false when 'resume' then true else existing.running end,
            revision = existing.revision + 1
        where existing.owner_id = caller and existing.revision = expected_revision
        returning existing.* into run;
        if not found then
            return jsonb_build_object('status', 'stale');
        end if;
    end if;

    virtual_now := case when run.running then run.virtual_anchor
        + greatest(server_now - run.real_anchor, interval '0') * run.speed else run.virtual_anchor end;
    return jsonb_build_object('status', 'ok', 'id', run.id, 'running', run.running,
        'speed', run.speed, 'revision', run.revision, 'virtual_ts', virtual_now, 'config', site_config);
end;
$$;

-- Only the invoker wrapper is exposed to PostgREST. The private implementation derives ownership from the JWT.
create function public.account_site_run(run_action text, expected_revision integer default null, requested_speed integer default null)
returns jsonb
language sql
security invoker
set search_path = ''
as $$
    select private.account_site_run(run_action, expected_revision, requested_speed);
$$;

revoke all on function private.account_site_run(text, integer, integer) from public, anon, authenticated;
revoke all on function public.account_site_run(text, integer, integer) from public, anon, authenticated;
grant execute on function private.account_site_run(text, integer, integer) to authenticated;
grant execute on function public.account_site_run(text, integer, integer) to authenticated;

commit;
