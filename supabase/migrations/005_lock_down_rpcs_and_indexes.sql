do $$
declare r record;
begin
  for r in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    if r.proname like 'agent\_%' or r.proname like 'svc\_%' then
      execute format('revoke execute on function %s from authenticated', r.sig);
      execute format('grant execute on function %s to service_role', r.sig);
    else
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
  end loop;
  for r in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname in ('norm_phone','touch','block_mutation','verify_caller') loop
    execute format('alter function %s set search_path = public, pg_catalog', r.sig);
  end loop;
end $$;

create index if not exists cases_assignee_idx on public.cases(assignee_id);
create index if not exists cases_category_idx on public.cases(category_id);
create index if not exists cases_department_idx on public.cases(department_id);
create index if not exists cases_ward_idx on public.cases(ward_id);
create index if not exists case_events_tenant_idx on public.case_events(tenant_id);
create index if not exists attachments_tenant_idx on public.attachments(tenant_id);
create index if not exists api_keys_tenant_idx on public.api_keys(tenant_id);
create index if not exists members_department_idx on public.members(department_id);
create index if not exists categories_department_idx on public.categories(department_id);
create index if not exists routing_tenant_idx on public.routing_rules(tenant_id);
