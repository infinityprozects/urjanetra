begin;
alter table public.demo_corrections
    add constraint demo_corrections_evidence_key unique (run_id, starts_at, id);

create table public.demo_corrective_tasks (
    id uuid primary key default gen_random_uuid(),
    run_id uuid not null references public.demo_runs(id) on delete cascade,
    starts_at timestamptz not null,
    assignee text not null check (char_length(btrim(assignee)) between 1 and 80),
    status text not null default 'assigned' check (status in ('assigned', 'in_progress', 'completed')),
    comparison_id uuid,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    unique (run_id, starts_at),
    check ((status = 'completed') = (comparison_id is not null)),
    foreign key (run_id, starts_at, comparison_id)
        references public.demo_corrections(run_id, starts_at, id) on delete cascade
);

alter table public.demo_corrective_tasks enable row level security;
revoke all on table public.demo_corrective_tasks from public, anon, authenticated;
grant select, insert, update on table public.demo_corrective_tasks to service_role;
commit;
