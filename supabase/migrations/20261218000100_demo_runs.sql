create table public.demo_runs (
    id uuid primary key default gen_random_uuid(),
    session_hash text not null unique check (session_hash ~ '^[0-9a-f]{64}$'),
    sector text not null default 'education'
        check (sector in ('education', 'residential', 'industrial', 'commercial')),
    real_anchor timestamptz not null,
    virtual_anchor timestamptz not null,
    revision integer not null default 0 check (revision >= 0),
    speed integer not null default 1 check (speed in (1, 10, 60, 1440)),
    running boolean not null default true,
    created_at timestamptz not null default now()
);

alter table public.demo_runs enable row level security;
revoke all on table public.demo_runs from public, anon, authenticated;
grant select, insert, update on table public.demo_runs to service_role;
