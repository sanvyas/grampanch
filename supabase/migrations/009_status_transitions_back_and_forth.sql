-- 009: allow moving a case back and forth.
-- Bug fixed: the Reopen button asked for status 'assigned', which the function rejected as invalid_transition.
-- Now:  new/assigned -> in_progress | resolved
--       in_progress  -> assigned (put back) | resolved
--       resolved     -> closed | reopened (assigned, or in_progress)
--       closed       -> reopened (assigned, or in_progress)
-- Reopening needs case.reopen_close and a note; it goes back to the previous officer if there is one, else to 'new'.
create or replace function public.case_set_status(p_case uuid, p_status text, p_note text default null)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare c cases; v_uid uuid := auth.uid(); v_name text; v_old text; v_own boolean; v_target text;
begin
  if not app.has_perm('case.status') then raise exception 'not_allowed'; end if;
  select * into c from cases where id = p_case for update;
  if not found or not app.can_see_case(c.tenant_id, c.department_id, c.assignee_id) then raise exception 'not_found'; end if;
  v_own := app.status_scope() = 'own';
  if v_own and c.assignee_id is not null and c.assignee_id <> v_uid then raise exception 'not_allowed'; end if;
  select full_name into v_name from members where user_id = v_uid;
  v_old := c.status;
  if c.status in ('resolved','closed') and p_status in ('new','assigned','in_progress') then
    -- reopen
    if not app.has_perm('case.reopen_close') then raise exception 'not_allowed'; end if;
    if p_note is null or length(trim(p_note)) < 3 then raise exception 'note_required'; end if;
    v_target := case when p_status = 'in_progress' then 'in_progress' when c.assignee_id is not null then 'assigned' else 'new' end;
    update cases set status = v_target, resolved_at = null, closed_at = null, reopened_count = reopened_count + 1,
      sla_due_at = greatest(sla_due_at, now() + interval '24 hours') where id = p_case;
    insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note, visibility)
      values (c.tenant_id, c.id, v_uid, v_name, 'reopened', v_old, v_target, left(trim(p_note), 500), 'internal');
    return;
  elsif p_status = 'in_progress' and c.status in ('new','assigned') then
    update cases set status = 'in_progress', assignee_id = coalesce(assignee_id, case when v_own then v_uid end) where id = p_case;
  elsif p_status in ('assigned','new') and c.status = 'in_progress' then
    v_target := case when c.assignee_id is not null then 'assigned' else 'new' end;
    update cases set status = v_target where id = p_case;
    p_status := v_target;
  elsif p_status = 'resolved' and c.status in ('new','assigned','in_progress') then
    if p_note is null or length(trim(p_note)) < 3 then raise exception 'note_required'; end if;
    update cases set status = 'resolved', resolved_at = now(), resolution_note = left(trim(p_note), 500) where id = p_case;
  elsif p_status = 'closed' and c.status = 'resolved' then
    if not app.has_perm('case.reopen_close') then raise exception 'not_allowed'; end if;
    update cases set status = 'closed', closed_at = now() where id = p_case;
  else
    raise exception 'invalid_transition';
  end if;
  insert into case_events (tenant_id, case_id, actor_id, actor_name, event_type, from_value, to_value, note, visibility)
    values (c.tenant_id, c.id, v_uid, v_name, 'status_changed', v_old, p_status, left(p_note, 500), case when p_status = 'resolved' then 'public' else 'internal' end);
end $function$;
