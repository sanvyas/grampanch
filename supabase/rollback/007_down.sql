-- Restores admin_tenants() as it was before migration 007 (no rental or GST columns).
create or replace function public.admin_tenants() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not app.is_platform_admin() then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from (
    select t.id, t.slug, t.name, t.state, t.district, t.block, t.status, t.is_demo, t.created_at,
      (select count(*) from members m where m.tenant_id = t.id and m.active) as members,
      (select count(*) from cases c where c.tenant_id = t.id) as cases_total,
      (select count(*) from cases c where c.tenant_id = t.id and c.status in ('new','assigned','in_progress')) as cases_open,
      (select coalesce(sum(qty),0) from usage_events u where u.tenant_id = t.id and u.kind = 'agent_call' and u.created_at > now() - interval '30 days') as minutes_30d,
      (select coalesce(sum(cost_inr),0) from usage_events u where u.tenant_id = t.id and u.created_at > now() - interval '30 days') as cost_30d,
      (select max(created_at) from cases c where c.tenant_id = t.id) as last_case_at,
      (select prefix from api_keys k where k.tenant_id = t.id and k.revoked_at is null order by created_at desc limit 1) as key_prefix
    from tenants t) r), '[]'::jsonb);
end $$;
