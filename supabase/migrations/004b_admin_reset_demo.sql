
create or replace function public.admin_reset_demo(p_tenant uuid) returns int
language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  if not app.is_platform_admin() then raise exception 'not_allowed'; end if;
  if not exists (select 1 from tenants where id = p_tenant and is_demo) then raise exception 'not_demo'; end if;
  perform set_config('app.allow_purge', 'on', true);
  delete from cases where tenant_id = p_tenant;
  delete from usage_events where tenant_id = p_tenant and kind in ('case_created','agent_call','verify_fail');
  v_n := app.seed_demo_cases(p_tenant);
  perform set_config('app.allow_purge', 'off', true);
  perform app.log_audit(p_tenant, auth.uid(), 'platform_admin', 'demo_reset', p_tenant::text, jsonb_build_object('cases', v_n));
  return v_n;
end $$;
grant execute on function public.admin_reset_demo(uuid) to authenticated, service_role;
