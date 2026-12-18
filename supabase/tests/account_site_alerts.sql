-- Run with psql against a local database after applying migrations.
begin;

insert into auth.users (id) values
    ('5f4dab01-c2c9-4978-acd0-73718fc29f60'),
    ('e181ee55-104e-4a08-aafd-b894789bbb52');
insert into public.account_sites (owner_id, config) values
    ('5f4dab01-c2c9-4978-acd0-73718fc29f60', '{"name":"First site"}'),
    ('e181ee55-104e-4a08-aafd-b894789bbb52', '{"name":"Second site"}');

set local role authenticated;
select set_config('request.jwt.claim.sub', '5f4dab01-c2c9-4978-acd0-73718fc29f60', true);
select public.account_site_activity('read');
reset role;

set local role service_role;
do $$
declare
    scheduled text;
    observed_at timestamptz := clock_timestamp();
begin
    scheduled := public.schedule_account_site_load(
        '5f4dab01-c2c9-4978-acd0-73718fc29f60', 0, '{"name":"First site"}',
        '55f90064-b8a5-4cd8-b799-42979cc01202', observed_at, observed_at + interval '5 minutes', 3, '{}'
    );
    if scheduled is distinct from 'scheduled' then
        raise exception 'Site event was not persisted';
    end if;
    scheduled := public.schedule_account_site_load(
        '5f4dab01-c2c9-4978-acd0-73718fc29f60', 1, '{"name":"First site"}',
        '55f90064-b8a5-4cd8-b799-42979cc01202', observed_at, observed_at + interval '10 minutes', 3, '{}'
    );
    if scheduled is distinct from 'already_scheduled' then
        raise exception 'A second pending event for the same room was accepted';
    end if;
end;
$$;
reset role;

set local role authenticated;
do $$
declare
    own_events jsonb;
    event_id uuid;
    other_events jsonb;
begin
    own_events := public.account_site_activity('read')->'events';
    event_id := (own_events->0->>'id')::uuid;
    if jsonb_array_length(own_events) is distinct from 1 or event_id is null then
        raise exception 'Reopening the run lost its event';
    end if;

    perform set_config('request.jwt.claim.sub', 'e181ee55-104e-4a08-aafd-b894789bbb52', true);
    other_events := public.account_site_activity('read', selected_event => event_id)->'events';
    if other_events is distinct from '[]'::jsonb then
        raise exception 'Selecting a foreign event revealed its data';
    end if;
    begin
        perform public.schedule_account_site_load(
            '5f4dab01-c2c9-4978-acd0-73718fc29f60', 1, '{"name":"First site"}',
            '55f90064-b8a5-4cd8-b799-42979cc01202', clock_timestamp(), clock_timestamp(), 3, '{}'
        );
        raise exception 'An authenticated client reached the privileged scheduling function';
    exception when insufficient_privilege then null;
    end;
    begin
        perform id from public.account_site_load_events where id = event_id;
        raise exception 'Direct event reads must be denied';
    exception when insufficient_privilege then null;
    end;
end;
$$;
reset role;

rollback;
