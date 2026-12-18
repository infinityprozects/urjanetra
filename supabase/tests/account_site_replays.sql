-- Run with psql against a local database after applying migrations.
begin;

insert into auth.users (id) values
    ('5f4dab01-c2c9-4978-acd0-73718fc29f60'),
    ('e181ee55-104e-4a08-aafd-b894789bbb52');
insert into public.account_sites (owner_id, config) values
    ('5f4dab01-c2c9-4978-acd0-73718fc29f60', '{"tariff":{"regular_paise":900}}'),
    ('e181ee55-104e-4a08-aafd-b894789bbb52', '{}');
insert into public.account_site_runs (id, owner_id, real_anchor, virtual_anchor) values
    ('b8dcbee8-144e-4edf-88b4-38f4b1ad11a4', '5f4dab01-c2c9-4978-acd0-73718fc29f60', now(), now());
insert into public.account_site_load_events (id, run_id, room_id, starts_at, ends_at, extra_kw, created_revision, meter_context)
values ('1a21a283-1b5f-4269-a913-61eab2054df2', 'b8dcbee8-144e-4edf-88b4-38f4b1ad11a4',
    '55f90064-b8a5-4cd8-b799-42979cc01202', now() - interval '30 minutes', now(), 3, 1, '{}');

set local role service_role;
do $$
declare
    owner_id uuid := '5f4dab01-c2c9-4978-acd0-73718fc29f60';
    event_id uuid := '1a21a283-1b5f-4269-a913-61eab2054df2';
begin
    if public.save_account_site_replay(owner_id, event_id, 1, '{"regular_paise":900}', '{}') <> 'stale'
        or public.save_account_site_replay(owner_id, event_id, 0, '{"regular_paise":800}', '{}') <> 'stale'
        or public.save_account_site_replay('e181ee55-104e-4a08-aafd-b894789bbb52', event_id, 0, null, '{}') <> 'unavailable' then
        raise exception 'Stale or foreign approvals must be rejected';
    end if;
    if public.save_account_site_replay(owner_id, event_id, 0, '{"regular_paise":900}', '{"avoided_inr":10}') <> 'saved'
        or public.save_account_site_replay(owner_id, event_id, 0, '{"regular_paise":900}', '{"avoided_inr":99}') <> 'saved' then
        raise exception 'Replay save and repeat approval should both succeed';
    end if;
end;
$$;
reset role;

set local role authenticated;
do $$
declare
    event_id uuid := '1a21a283-1b5f-4269-a913-61eab2054df2';
begin
    perform set_config('request.jwt.claim.sub', '5f4dab01-c2c9-4978-acd0-73718fc29f60', true);
    if public.account_site_replays(event_id) is distinct from '[{"avoided_inr":10}]'::jsonb then
        raise exception 'Reopening must return the original saved replay';
    end if;
    perform set_config('request.jwt.claim.sub', 'e181ee55-104e-4a08-aafd-b894789bbb52', true);
    if public.account_site_replays(event_id) is distinct from '[]'::jsonb then
        raise exception 'The second account received replay evidence';
    end if;
    begin
        perform replay.event_id from public.account_site_replays as replay limit 1;
        raise exception 'Direct replay reads must be denied';
    exception when insufficient_privilege then null;
    end;
end;
$$;
reset role;
rollback;
