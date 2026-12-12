-- 006_roles_permissions: roles become rows of permissions. members.role stays and is kept in sync
-- (legacy_key) so the previously deployed web app and admin-api keep working during rollout.

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references public.tenants(id) on delete cascade,
  key text,
  name_en text not null,
  name_hi text not null,
  is_preset boolean not null default false,
  legacy_key text not null default 'viewer' check (legacy_key in ('tenant_admin','supervisor','officer','viewer')),
  case_scope text not null default 'all' check (case_scope in ('all','department','assigned')),
  status_scope text not null default 'any' check (status_scope in ('any','own')),
  permissions text[] not null default '{}',
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint roles_perms_valid check (permissions <@ array['case.create','case.comment','case.status','case.reopen_close','case.assign','case.phone','assignable','receives_cases','dashboard.view','team.manage','roles.manage','settings.manage']::text[])
);
create unique index roles_tenant_key_uq on public.roles (tenant_id, key) where key is not null;
create unique index roles_tenant_name_uq on public.roles (tenant_id, lower(name_en));
alter table public.roles enable row level security;
create policy roles_read on public.roles for select to authenticated using (tenant_id = (select app.tenant_id()));
revoke all on public.roles from anon, authenticated;
grant select on public.roles to authenticated;
grant all on public.roles to service_role;

alter table public.members add column role_id uuid references public.roles(id);
create index members_role_idx on public.members (role_id);

create or replace function app.seed_roles(p_tenant uuid) returns void language plpgsql security definer set search_path to 'public' as $$
begin
  insert into roles (tenant_id, key, name_en, name_hi, is_preset, legacy_key, case_scope, status_scope, permissions) values
   (p_tenant, 'tenant_admin', 'Panchayat admin', 'पंचायत प्रशासक', true, 'tenant_admin', 'all', 'any',
     array['case.create','case.comment','case.status','case.reopen_close','case.assign','case.phone','assignable','dashboard.view','team.manage','roles.manage','settings.manage']),
   (p_tenant, 'supervisor', 'Supervisor', 'सुपरवाइज़र', true, 'supervisor', 'all', 'any',
     array['case.create','case.comment','case.status','case.reopen_close','case.assign','case.phone','assignable','dashboard.view','team.manage','roles.manage']),
   (p_tenant, 'officer', 'Officer', 'अधिकारी', true, 'officer', 'department', 'own',
     array['case.create','case.comment','case.status','assignable','receives_cases','dashboard.view']),
   (p_tenant, 'viewer', 'Sarpanch (view only)', 'सरपंच (सिर्फ़ देखें)', true, 'viewer', 'all', 'any',
     array['dashboard.view'])
  on conflict do nothing;
end $$;

create or replace function app.tenants_seed_roles() returns trigger language plpgsql security definer set search_path to 'public' as $$
begin perform app.seed_roles(new.id); return new; end $$;
create trigger tenants_seed_roles after insert on public.tenants for each row execute function app.tenants_seed_roles();

do $$ declare t record; begin for t in select id from tenants loop perform app.seed_roles(t.id); end loop; end $$;
update public.members m set role_id = r.id from public.roles r where r.tenant_id = m.tenant_id and r.key = m.role and m.role_id is null;
alter table public.members alter column role_id set not null;

create or replace function app.members_sync_role() returns trigger language plpgsql set search_path to 'public' as $$
declare r roles;
begin
  if tg_op = 'INSERT' then
    if new.role_id is null then
      select * into r from roles where tenant_id = new.tenant_id and key = new.role;
    else
      select * into r from roles where id = new.role_id and tenant_id = new.tenant_id;
    end if;
    if not found then raise exception 'invalid_role'; end if;
    new.role_id := r.id; new.role := r.legacy_key;
  elsif new.role_id is distinct from old.role_id then
    select * into r from roles where id = new.role_id and tenant_id = new.tenant_id;
    if not found then raise exception 'invalid_role'; end if;
    new.role := r.legacy_key;
  elsif new.role is distinct from old.role then
    select * into r from roles where tenant_id = new.tenant_id and key = new.role;
    if not found then raise exception 'invalid_role'; end if;
    new.role_id := r.id;
  end if;
  return new;
end $$;
create trigger members_sync_role before insert or update of role, role_id on public.members for each row execute function app.members_sync_role();

create or replace function app.has_perm(p text) returns boolean language sql stable security definer set search_path to 'public' as $$
  select coalesce((select p = any(r.permissions) from members m join tenants t on t.id = m.tenant_id and t.status = 'active' join roles r on r.id = m.role_id where m.user_id = auth.uid() and m.active), false)
$$;
create or replace function app.status_scope() returns text language sql stable security definer set search_path to 'public' as $$
  select r.status_scope from members m join tenants t on t.id = m.tenant_id and t.status = 'active' join roles r on r.id = m.role_id where m.user_id = auth.uid() and m.active
$$;

create or replace function app.can_see_case(c_tenant uuid, c_dept uuid, c_assignee uuid) returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from members m join tenants t on t.id = m.tenant_id join roles r on r.id = m.role_id
    where m.user_id = auth.uid() and m.active and t.status = 'active' and m.tenant_id = c_tenant
      and (r.case_scope = 'all'
           or (r.case_scope = 'department' and (m.department_id = c_dept or m.user_id = c_assignee))
           or (r.case_scope = 'assigned' and m.user_id = c_assignee)))
$$;

create or replace function app.proof_ok(p_name text, p_write boolean) returns boolean language plpgsql stable security definer set search_path to 'public' as $$
begin
  if p_name !~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$' then return false; end if;
  if split_part(p_name,'/',1)::uuid is distinct from app.tenant_id() then return false; end if;
  if not app.can_see_case_id(split_part(p_name,'/',2)::uuid) then return false; end if;
  if p_write and not app.has_perm('case.comment') then return false; end if;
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
    select m.user_id into v_assignee from members m join roles ro on ro.id = m.role_id
      where m.tenant_id = c.tenant_id and 'receives_cases' = any(ro.permissions) and m.active and m.department_id = c.department_id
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
  if not app.has_perm('case.comment') then raise exception 'not_allowed'; end if;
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
  if not app.has_perm('case.comment') then raise exception 'not_allowed'; end if;
  if p_note is null or length(trim(p_note)) < 1 then raise exception 'note_required'; end if;
  select * into c from cases where id = p_case;
  if not found or not app.can_see_case(c.tenant_id, c.department_id, c.assignee_id) then raise exception 'not_found'; end if;
  select full_name into v_name from members where user_id = auth.uid();
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, note, visibility) values (c.tenant_id, c.id, auth.uid(), v_name, 'comment', left(trim(p_note), 1000), case when p_public then 'public' else 'internal' end);
  update cases set updated_at = now() where id = p_case;
end $function$;

create or replace function public.case_assign(p_case uuid, p_assignee uuid default null, p_department uuid default null, p_note text default null) returns void language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_actor text; v_from text; v_m members; v_dept_name text; v_scope text;
begin
  if not app.has_perm('case.assign') then raise exception 'not_allowed'; end if;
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
  select m.* into v_m from members m join roles ro on ro.id = m.role_id where m.user_id = p_assignee and m.tenant_id = c.tenant_id and m.active and 'assignable' = any(ro.permissions);
  if not found then raise exception 'not_found'; end if;
  select case_scope into v_scope from roles where id = v_m.role_id;
  if v_scope = 'department' and v_m.department_id is distinct from c.department_id then raise exception 'wrong_department'; end if;
  update cases set assignee_id = p_assignee, status = case when status = 'new' then 'assigned' else status end where id = p_case;
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note) values (c.tenant_id, c.id, auth.uid(), v_actor, 'assigned', coalesce(v_from, 'Unassigned'), v_m.full_name, left(p_note, 500));
end $function$;

create or replace function public.case_create_manual(p jsonb) returns jsonb language plpgsql security definer set search_path to 'public' as $function$
declare v_name text;
begin
  if not app.has_perm('case.create') then raise exception 'not_allowed'; end if;
  select full_name into v_name from members where user_id = auth.uid();
  return app.create_case_core(app.tenant_id(), p->>'title', p->>'description', p->>'category', p->>'ward', p->>'location', p->>'priority', p->>'name', p->>'phone', coalesce(p->>'language','hi'), 'manual', null, auth.uid(), v_name);
end $function$;

create or replace function public.case_get_phone(p_case uuid) returns text language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_name text;
begin
  if not app.has_perm('case.phone') then raise exception 'not_allowed'; end if;
  select * into c from cases where id = p_case;
  if not found or c.tenant_id <> app.tenant_id() then raise exception 'not_found'; end if;
  select full_name into v_name from members where user_id = auth.uid();
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, note) values (c.tenant_id, c.id, auth.uid(), v_name, 'phone_viewed', 'Viewed the caller phone number');
  return c.reporter_phone;
end $function$;

create or replace function public.case_set_status(p_case uuid, p_status text, p_note text default null) returns void language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_uid uuid := auth.uid(); v_name text; v_old text; v_own boolean;
begin
  if not app.has_perm('case.status') then raise exception 'not_allowed'; end if;
  select * into c from cases where id = p_case for update;
  if not found or not app.can_see_case(c.tenant_id, c.department_id, c.assignee_id) then raise exception 'not_found'; end if;
  v_own := app.status_scope() = 'own';
  if v_own and c.assignee_id is not null and c.assignee_id <> v_uid then raise exception 'not_allowed'; end if;
  select full_name into v_name from members where user_id = v_uid;
  v_old := c.status;
  if p_status = 'in_progress' and c.status in ('new','assigned') then
    update cases set status = 'in_progress', assignee_id = coalesce(assignee_id, case when v_own then v_uid end) where id = p_case;
  elsif p_status = 'in_progress' and c.status in ('resolved','closed') then
    if not app.has_perm('case.reopen_close') then raise exception 'not_allowed'; end if;
    update cases set status = 'in_progress', resolved_at = null, closed_at = null, reopened_count = reopened_count + 1, sla_due_at = greatest(sla_due_at, now() + interval '24 hours') where id = p_case;
    insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note, visibility) values (c.tenant_id, c.id, v_uid, v_name, 'reopened', v_old, 'in_progress', p_note, 'internal');
    return;
  elsif p_status = 'resolved' and c.status in ('new','assigned','in_progress') then
    if p_note is null or length(trim(p_note)) < 3 then raise exception 'note_required'; end if;
    update cases set status = 'resolved', resolved_at = now(), resolution_note = left(trim(p_note), 500) where id = p_case;
  elsif p_status = 'closed' and c.status = 'resolved' then
    if not app.has_perm('case.reopen_close') then raise exception 'not_allowed'; end if;
    update cases set status = 'closed', closed_at = now() where id = p_case;
  else
    raise exception 'invalid_transition';
  end if;
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note, visibility) values (c.tenant_id, c.id, v_uid, v_name, 'status_changed', v_old, p_status, left(p_note, 500), case when p_status = 'resolved' then 'public' else 'internal' end);
end $function$;

create or replace function public.tenant_update_settings(p jsonb) returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not app.has_perm('settings.manage') then raise exception 'not_allowed'; end if;
  update tenants set settings = settings || (select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) from jsonb_each(p) where key in ('agent_name','default_language','office_hours','helpline','panchayat_phone','ai_triage')) where id = app.tenant_id();
  perform app.log_audit(app.tenant_id(), auth.uid(), 'tenant_admin', 'settings_updated', null, p);
end $function$;

create or replace function public.me() returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare m members; t tenants; ro roles; v_block boolean := false;
begin
  select * into m from members where user_id = auth.uid();
  if m.user_id is not null then
    select * into t from tenants where id = m.tenant_id;
    select * into ro from roles where id = m.role_id;
    v_block := (not m.active) or t.status <> 'active';
  end if;
  return jsonb_build_object(
    'user_id', auth.uid(), 'is_platform_admin', app.is_platform_admin(), 'blocked', v_block,
    'member', case when m.user_id is null then null else to_jsonb(m) || jsonb_build_object('perms', to_jsonb(ro.permissions), 'case_scope', ro.case_scope, 'status_scope', ro.status_scope, 'role_name_en', ro.name_en, 'role_name_hi', ro.name_hi) end,
    'tenant', case when t.id is null then null else jsonb_build_object('id', t.id, 'slug', t.slug, 'name', t.name, 'name_hi', t.name_hi, 'state', t.state, 'district', t.district, 'block', t.block, 'status', t.status, 'is_demo', t.is_demo, 'settings', t.settings) end);
end $function$;

-- table policies: one read policy and explicit write policies, all permission based
drop policy if exists apikeys_read on public.api_keys;
create policy apikeys_read on public.api_keys for select to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_perm('settings.manage')));

do $$ declare t text; begin
  foreach t in array array['categories','departments','wards'] loop
    execute format('drop policy if exists %I on public.%I', t || '_write', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (tenant_id = (select app.tenant_id()) and (select app.has_perm(''settings.manage'')))', t || '_ins', t);
    execute format('create policy %I on public.%I for update to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_perm(''settings.manage''))) with check (tenant_id = (select app.tenant_id()) and (select app.has_perm(''settings.manage'')))', t || '_upd', t);
    execute format('create policy %I on public.%I for delete to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_perm(''settings.manage'')))', t || '_del', t);
  end loop;
end $$;

drop policy if exists routing_read on public.routing_rules;
drop policy if exists routing_write on public.routing_rules;
create policy routing_read on public.routing_rules for select to authenticated using (tenant_id = (select app.tenant_id()) and ((select app.has_perm('case.assign')) or (select app.has_perm('settings.manage'))));
create policy routing_ins on public.routing_rules for insert to authenticated with check (tenant_id = (select app.tenant_id()) and (select app.has_perm('settings.manage')));
create policy routing_upd on public.routing_rules for update to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_perm('settings.manage'))) with check (tenant_id = (select app.tenant_id()) and (select app.has_perm('settings.manage')));
create policy routing_del on public.routing_rules for delete to authenticated using (tenant_id = (select app.tenant_id()) and (select app.has_perm('settings.manage')));
