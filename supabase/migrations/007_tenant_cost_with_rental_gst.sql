-- Per-panchayat monthly cost now includes the phone-number rental (non-demo, active tenants) and GST.
-- Rates are read from platform_settings.rates using the same keys agent_call_ended uses.
create or replace function public.admin_tenants() returns jsonb
language plpgsql stable security definer set search_path to 'public' as $$
declare v_r jsonb := coalesce((select value from platform_settings where key = 'rates'), '{}'::jsonb);
        v_rent numeric := coalesce((v_r->>'number_rental_inr')::numeric, 59);
        v_gst numeric := coalesce((v_r->>'gst_percent')::numeric, 18);
begin
  if not app.is_platform_admin() then raise exception 'not_allowed'; end if;
  return coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at) from (
    select t.id, t.slug, t.name, t.state, t.district, t.block, t.status, t.is_demo, t.created_at,
      (select count(*) from members m where m.tenant_id = t.id and m.active) as members,
      (select count(*) from cases c where c.tenant_id = t.id) as cases_total,
      (select count(*) from cases c where c.tenant_id = t.id and c.status in ('new','assigned','in_progress')) as cases_open,
      (select coalesce(sum(qty),0) from usage_events u where u.tenant_id = t.id and u.kind = 'agent_call' and u.created_at > now() - interval '30 days') as minutes_30d,
      (select coalesce(sum(cost_inr),0) from usage_events u where u.tenant_id = t.id and u.created_at > now() - interval '30 days') as cost_30d,
      case when t.is_demo or t.status <> 'active' then 0 else v_rent end as rental_30d,
      round(((select coalesce(sum(cost_inr),0) from usage_events u where u.tenant_id = t.id and u.created_at > now() - interval '30 days')
             + case when t.is_demo or t.status <> 'active' then 0 else v_rent end) * (1 + v_gst / 100), 2) as total_30d_gst,
      (select max(created_at) from cases c where c.tenant_id = t.id) as last_case_at,
      (select prefix from api_keys k where k.tenant_id = t.id and k.revoked_at is null order by created_at desc limit 1) as key_prefix
    from tenants t) r), '[]'::jsonb);
end $$;
