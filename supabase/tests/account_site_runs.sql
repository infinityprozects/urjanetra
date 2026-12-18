-- Run with psql against a local database after applying migrations.
begin;

insert into auth.users (id) values
    ('5f4dab01-c2c9-4978-acd0-73718fc29f60'),
    ('e181ee55-104e-4a08-aafd-b894789bbb52');
insert into public.account_sites (owner_id, config) values
    ('5f4dab01-c2c9-4978-acd0-73718fc29f60', '{"name":"First site"}'),
    ('e181ee55-104e-4a08-aafd-b894789bbb52', '{"name":"Second site"}');

set local role anon;
do $$
begin
    perform public.account_site_run('read');
    raise exception 'Anonymous callers must be denied';
exception when insufficient_privilege then null;
end;
$$;
reset role;

set local role authenticated;
do $$
declare
    first_run jsonb;
    paused jsonb;
    faster jsonb;
    second_run jsonb;
    reopened jsonb;
begin
    perform set_config('request.jwt.claim.sub', '5f4dab01-c2c9-4978-acd0-73718fc29f60', true);
    first_run := public.account_site_run('read');
    if first_run->>'status' is distinct from 'ok' then
        raise exception 'The first account could not initialize its run';
    end if;
    paused := public.account_site_run('pause', 0);
    faster := public.account_site_run('speed', 1, 60);
    if paused->>'running' is distinct from 'false'
        or faster->>'speed' is distinct from '60'
        or faster->>'revision' is distinct from '2'
        or faster->>'virtual_ts' is distinct from paused->>'virtual_ts'
        or public.account_site_run('resume', 1)->>'status' is distinct from 'stale' then
        raise exception 'Clock transition lost paused time or accepted a stale revision';
    end if;

    perform set_config('request.jwt.claim.sub', 'e181ee55-104e-4a08-aafd-b894789bbb52', true);
    second_run := public.account_site_run('read');
    if second_run->>'status' is distinct from 'ok'
        or second_run->'config'->>'name' is distinct from 'Second site'
        or second_run->>'id' is not distinct from first_run->>'id'
        or second_run->>'revision' is distinct from '0' then
        raise exception 'The second account did not receive a separate run';
    end if;
    perform public.account_site_run('speed', 0, 1440);
    begin
        update public.account_site_runs set speed = 1440 where id = (first_run->>'id')::uuid;
        raise exception 'Direct clock writes must be denied';
    exception when insufficient_privilege then null;
    end;
    begin
        perform id from public.account_site_runs where id = (first_run->>'id')::uuid;
        raise exception 'Direct clock reads must be denied';
    exception when insufficient_privilege then null;
    end;

    perform set_config('request.jwt.claim.sub', '5f4dab01-c2c9-4978-acd0-73718fc29f60', true);
    reopened := public.account_site_run('read');
    if reopened is distinct from faster or reopened->>'id' is distinct from first_run->>'id' then
        raise exception 'Reopening the first run lost state or reflected the second account’s change';
    end if;
end;
$$;
reset role;

rollback;
