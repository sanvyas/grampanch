-- Rollback for 006_roles_permissions. Restores the role-name based checks exactly as they were.
-- Run order matters: restore functions and policies first, then drop the new objects.

create or replace function app.can_see_case(c_tenant uuid, c_dept uuid, c_assignee uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from members m join tenants t on t.id = m.tenant_id where m.user_id = auth.uid() and m.active and t.status = 'active' and m.tenant_id = c_tenant and (m.role in ('tenant_admin','supervisor','viewer') or m.department_id = c_dept or m.user_id = c_assignee))
$$;

create or replace function app.proof_ok(p_name text, p_write boolean) returns boolean language plpgsql stable security definer set search_path to 'public' as $$
begin
  if p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' then return false; end if;
  if split_part(p_name,'/',1)::uuid is distinct from app.tenant_id() then return false; end if;
  if not app.can_see_case_id(split_part(p_name,'/',2)::uuid) then return false; end if;
  if p_write and app.role() = 'viewer' then return false; end if;
  return true;
end $$;

create or replace function app.auto_assign(p_case uuid) returns void language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_assignee uuid; v_name text; v_why text;
begin
  select * into c from cases where id = p_case;
  select r.assignee_id into v_assignee from routing_rules r join members m on m.user_id = r.assignee_id and m.active
    where r.tenant_id = c.tenant_id and (r.category_id is null or r.category_id = c.category_id) and (r.ward_id is null or r.ward_id = c.ward_id)
      and (r.category_id is not null or r.ward_id is not null)
    order by ((r.category_id is not null)::int + (r.ward_id is not null)::int) desc limit 1;
  if v_assignee is not null then v_why := 'Routing rule'; end if;
  if v_assignee is null then
    select m.user_id into v_assignee from members m where m.tenant_id = c.tenant_id and m.role = 'officer' and m.active and m.department_id = c.department_id
      order by (select count(*) from cases x where x.assignee_id = m.user_id and x.status in ('new','assigned','in_progress')), m.created_at, m.user_id limit 1;
    if v_assignee is not null then v_why := 'Least busy officer in department'; end if;
  end if;
  if v_assignee is null then
    insert into case_events (tenant_id, case_id, actor_name, event_type, note) values (c.tenant_id, c.id, 'Auto-assign', 'comment', 'No officer found for this department. A supervisor needs to assign it.');
    return;
  end if;
  select full_name into v_name from members where user_id = v_assignee;
  update cases set assignee_id = v_assignee, status = case when status = 'new' then 'assigned' else status end where id = p_case;
  insert into case_events (tenant_id, case_id, actor_name, event_type, from_value, to_value, note) values (c.tenant_id, c.id, 'Auto-assign', 'assigned', null, v_name, v_why);
end $function$;

create or replace function public.case_add_attachment(p_case uuid, p_path text, p_caption text default null) returns void language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_name text;
begin
  if app.role() is null or app.role() = 'viewer' then raise exception 'not_allowed'; end if;
  select * into c from cases where id = p_case;
  if not found or not app.can_see_case(c.tenant_id, c.department_id, c.assignee_id) then raise exception 'not_found'; end if;
  if p_path not like (c.tenant_id::text || '/' || c.id::text || '/%') then raise exception 'bad_path'; end if;
  select full_name into v_name from members where user_id = auth.uid();
  insert into attachments (tenant_id, case_id, storage_path, caption, uploaded_by, uploaded_by_name) values (c.tenant_id, c.id, p_path, left(p_caption, 200), auth.uid(), v_name);
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, note) values (c.tenant_id, c.id, auth.uid(), v_name, 'attachment_added', coalesce(left(p_caption, 200), 'Photo added'));
end $function$;

create or replace function public.case_add_comment(p_case uuid, p_note text, p_public boolean default false) returns void language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_name text;
begin
  if app.role() is null or app.role() = 'viewer' then raise exception 'not_allowed'; end if;
  if p_note is null or length(trim(p_note)) < 1 then raise exception 'note_required'; end if;
  select * into c from cases where id = p_case;
  if not found or not app.can_see_case(c.tenant_id, c.department_id, c.assignee_id) then raise exception 'not_found'; end if;
  select full_name into v_name from members where user_id = auth.uid();
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, note, visibility) values (c.tenant_id, c.id, auth.uid(), v_name, 'comment', left(trim(p_note), 1000), case when p_public then 'public' else 'internal' end);
  update cases set updated_at = now() where id = p_case;
end $function$;

create or replace function public.case_assign(p_case uuid, p_assignee uuid default null, p_department uuid default null, p_note text default null) returns void language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_actor text; v_from text; v_m members; v_dept_name text;
begin
  if app.role() not in ('tenant_admin','supervisor') then raise exception 'not_allowed'; end if;
  select * into c from cases where id = p_case for update;
  if not found or c.tenant_id <> app.tenant_id() then raise exception 'not_found'; end if;
  if c.status in ('resolved','closed') then raise exception 'invalid_transition'; end if;
  select full_name into v_actor from members where user_id = auth.uid();
  select full_name into v_from from members where user_id = c.assignee_id;
  if p_department is not null and p_department <> c.department_id then
    select name_en into v_dept_name from departments where id = p_department and tenant_id = c.tenant_id;
    if v_dept_name is null then raise exception 'not_found'; end if;
    update cases set department_id = p_department, assignee_id = null, status = 'new' where id = p_case;
    insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note) values (c.tenant_id, c.id, auth.uid(), v_actor, 'assigned', coalesce(v_from, 'Unassigned'), v_dept_name, coalesce(p_note, 'Moved to another department'));
    v_from := null;
    if p_assignee is null then perform app.auto_assign(p_case); return; end if;
    c.department_id := p_department;
  end if;
  if p_assignee is null then raise exception 'assignee_required'; end if;
  select * into v_m from members where user_id = p_assignee and tenant_id = c.tenant_id and active and role in ('officer','supervisor','tenant_admin');
  if not found then raise exception 'not_found'; end if;
  if v_m.role = 'officer' and v_m.department_id is distinct from c.department_id then raise exception 'wrong_department'; end if;
  update cases set assignee_id = p_assignee, status = case when status = 'new' then 'assigned' else status end where id = p_case;
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note) values (c.tenant_id, c.id, auth.uid(), v_actor, 'assigned', coalesce(v_from, 'Unassigned'), v_m.full_name, left(p_note, 500));
end $function$;

create or replace function public.case_create_manual(p jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_name text;
begin
  if app.role() not in ('tenant_admin','supervisor','officer') then raise exception 'not_allowed'; end if;
  select full_name into v_name from members where user_id = auth.uid();
  return app.create_case_core(app.tenant_id(), p->>'title', p->>'description', p->>'category', p->>'ward', p->>'location', p->>'priority', p->>'name', p->>'phone', coalesce(p->>'language','hi'), 'manual', null, auth.uid(), v_name);
end $function$;

create or replace function public.case_get_phone(p_case uuid) returns text language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_name text;
begin
  if app.role() not in ('tenant_admin','supervisor') then raise exception 'not_allowed'; end if;
  select * into c from cases where id = p_case;
  if not found or c.tenant_id <> app.tenant_id() then raise exception 'not_found'; end if;
  select full_name into v_name from members where user_id = auth.uid();
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, note) values (c.tenant_id, c.id, auth.uid(), v_name, 'phone_viewed', 'Viewed the caller phone number');
  return c.reporter_phone;
end $function$;

create or replace function public.case_set_status(p_case uuid, p_status text, p_note text default null) returns void language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_role text; v_uid uuid := auth.uid(); v_name text; v_old text;
begin
  v_role := app.role();
  if v_role is null or v_role = 'viewer' then raise exception 'not_allowed'; end if;
  select * into c from cases where id = p_case for update;
  if not found or not app.can_see_case(c.tenant_id, c.department_id, c.assignee_id) then raise exception 'not_found'; end if;
  if v_role = 'officer' and c.assignee_id is not null and c.assignee_id <> v_uid then raise exception 'not_allowed'; end if;
  select full_name into v_name from members where user_id = v_uid;
  v_old := c.status;
  if p_status = 'in_progress' and c.status in ('new','assigned') then
    update cases set status = 'in_progress', assignee_id = coalesce(assignee_id, case when v_role = 'officer' then v_uid end) where id = p_case;
  elsif p_status = 'in_progress' and c.status in ('resolved','closed') then
    if v_role not in ('tenant_admin','supervisor') then raise exception 'not_allowed'; end if;
    update cases set status = 'in_progress', resolved_at = null, closed_at = null, reopened_count = reopened_count + 1, sla_due_at = greatest(sla_due_at, now() + interval '24 hours') where id = p_case;
    insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note, visibility) values (c.tenant_id, c.id, v_uid, v_name, 'reopened', v_old, 'in_progress', p_note, 'internal');
    return;
  elsif p_status = 'resolved' and c.status in ('new','assigned','in_progress') then
    if p_note is null or length(trim(p_note)) < 3 then raise exception 'note_required'; end if;
    update cases set status = 'resolved', resolved_at = now(), resolution_note = left(trim(p_note), 500) where id = p_case;
  elsif p_status = 'closed' and c.status = 'resolved' then
    if v_role not in ('tenant_admin','supervisor') then raise exception 'not_allowed'; end if;
    update cases set status = 'closed', closed_at = now() where id = p_case;
  else
    raise exception 'invalid_transition';
  end if;
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note, visibility) values (c.tenant_id, c.id, v_uid, v_name, 'status_changed', v_old, p_status, left(p_note, 500), case when p_status = 'resolved' then 'public' else 'internal' end);
end $function$;

create or replace function public.tenant_update_settings(p jsonb) returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if app.role() <> 'tenant_admin' then raise exception 'not_allowed'; end if;
  update tenants set settings = settings || (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(p) where key in ('agent_name','default_language','office_hours','helpline','panchayat_phone','ai_triage')) where id = app.tenant_id();
  perform app.log_audit(app.tenant_id(), auth.uid(), 'tenant_admin', 'settings_updated', null, p);
end $function$;

create or replace function public.me() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare m members; t tenants; v_block boolean := false;
begin
  select * into m from members where user_id = auth.uid();
  if m.user_id is not null then select * into t from tenants where id = m.tenant_id; v_block := (not m.active) or t.status <> 'active'; end if;
  return jsonb_build_object('user_id', auth.uid(), 'is_platform_admin', app.is_platform_admin(), 'blocked', v_block,
    'member', case when m.user_id is null then null else to_jsonb(m) end,
    'tenant', case when t.id is null then null else jsonb_build_object('id', t.id, 'slug', t.slug, 'name', t.name, 'name_hi', t.name_hi, 'state', t.state, 'district', t.district, 'block', t.block, 'status', t.status, 'is_demo', t.is_demo, 'settings', t.settings) end);
end $function$;

drop policy if exists apikeys_read on public.api_keys;
create policy apikeys_read on public.api_keys for select using (tenant_id = (select app.tenant_id()) and (select app.role()) = 'tenant_admin');
do $$ declare t text; begin
  foreach t in array array['categories','departments','wards'] loop
    execute format('drop policy if exists %I on public.%I', t || '_ins', t);
    execute format('drop policy if exists %I on public.%I', t || '_upd', t);
    execute format('drop policy if exists %I on public.%I', t || '_del', t);
    execute format('create policy %I on public.%I for all using (tenant_id = (select app.tenant_id()) and (select app.role()) = ''tenant_admin'') with check (tenant_id = (select app.tenant_id()) and (select app.role()) = ''tenant_admin'')', t || '_write', t);
  end loop;
end $$;
drop policy if exists routing_read on public.routing_rules;
drop policy if exists routing_ins on public.routing_rules;
drop policy if exists routing_upd on public.routing_rules;
drop policy if exists routing_del on public.routing_rules;
create policy routing_read on public.routing_rules for select using (tenant_id = (select app.tenant_id()) and (select app.role()) = any (array['tenant_admin','supervisor']));
create policy routing_write on public.routing_rules for all using (tenant_id = (select app.tenant_id()) and (select app.role()) = 'tenant_admin') with check (tenant_id = (select app.tenant_id()) and (select app.role()) = 'tenant_admin');

drop trigger if exists members_sync_role on public.members;
drop trigger if exists tenants_seed_roles on public.tenants;
alter table public.members drop column if exists role_id;
drop function if exists app.members_sync_role();
drop function if exists app.tenants_seed_roles();
drop function if exists app.seed_roles(uuid);
drop function if exists app.has_perm(text);
drop function if exists app.status_scope();
drop table if exists public.roles;
