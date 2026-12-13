-- 010: dashboard can be filtered by department and by up to a year; new breakdown function lets every
-- chart widget regroup the same cases by status, priority, source, department, ward, category or officer.
-- Both functions run as the caller (RLS applies), so people only see numbers for cases they may see.
drop function if exists public.dashboard_stats(integer);
create or replace function public.dashboard_stats(p_days integer default 30, p_dept uuid default null)
 returns jsonb language plpgsql stable set search_path to 'public' as $function$
declare v_days int := greatest(1, least(coalesce(p_days,30), 365)); v_since timestamptz; res jsonb;
begin
  v_since := now() - make_interval(days => v_days);
  select jsonb_build_object(
    'open_total', count(*) filter (where status in ('new','assigned','in_progress')),
    'overdue', count(*) filter (where status in ('new','assigned','in_progress') and sla_due_at < now()),
    'unassigned', count(*) filter (where status = 'new'),
    'created', count(*) filter (where created_at >= v_since),
    'resolved', count(*) filter (where resolved_at >= v_since),
    'avg_resolution_hours', round((avg(extract(epoch from (resolved_at - created_at)) / 3600) filter (where resolved_at >= v_since))::numeric, 1),
    'sla_met_pct', round(100.0 * count(*) filter (where resolved_at >= v_since and resolved_at <= sla_due_at) / nullif(count(*) filter (where resolved_at >= v_since), 0), 0),
    'by_status', jsonb_build_object(
      'new', count(*) filter (where status = 'new'),
      'assigned', count(*) filter (where status = 'assigned'),
      'in_progress', count(*) filter (where status = 'in_progress'),
      'resolved', count(*) filter (where status = 'resolved'),
      'closed', count(*) filter (where status = 'closed'))
  ) into res from cases where (p_dept is null or department_id = p_dept);
  res := res || jsonb_build_object(
    'daily', coalesce((select jsonb_agg(jsonb_build_object('day', to_char(d, 'YYYY-MM-DD'),
        'created', (select count(*) from cases where (created_at at time zone 'Asia/Kolkata')::date = d::date and (p_dept is null or department_id = p_dept)),
        'resolved', (select count(*) from cases where (resolved_at at time zone 'Asia/Kolkata')::date = d::date and (p_dept is null or department_id = p_dept))) order by d)
      from generate_series((now() at time zone 'Asia/Kolkata')::date - (v_days - 1), (now() at time zone 'Asia/Kolkata')::date, interval '1 day') d), '[]'::jsonb),
    'attention', coalesce((select jsonb_agg(to_jsonb(x)) from (
      select id, case_no, title, priority, status, sla_due_at from cases
      where status in ('new','assigned','in_progress') and sla_due_at < now() and (p_dept is null or department_id = p_dept) order by sla_due_at limit 6) x), '[]'::jsonb)
  );
  return res;
end $function$;
grant execute on function public.dashboard_stats(integer, uuid) to authenticated;

create or replace function public.dashboard_breakdown(p_days integer default 30, p_dept uuid default null)
 returns jsonb language plpgsql stable set search_path to 'public' as $function$
declare v_since timestamptz := now() - make_interval(days => greatest(1, least(coalesce(p_days,30), 365)));
begin
  return coalesce((select jsonb_object_agg(dim, rows) from (
    select dim, jsonb_agg(jsonb_build_object('k', k, 'en', en, 'hi', hi, 'open', open, 'overdue', overdue, 'created', created, 'resolved', resolved, 'total', total) order by total desc) rows
    from (
      select dim, k, en, hi,
        count(*) filter (where status in ('new','assigned','in_progress')) open,
        count(*) filter (where status in ('new','assigned','in_progress') and sla_due_at < now()) overdue,
        count(*) filter (where created_at >= v_since) created,
        count(*) filter (where resolved_at >= v_since) resolved,
        count(*) total
      from (
        with c as (select status, priority, source, department_id, ward_id, category_id, assignee_id, sla_due_at, created_at, resolved_at from cases where p_dept is null or department_id = p_dept)
        select 'status' dim, status::text k, null::text en, null::text hi, status, sla_due_at, created_at, resolved_at from c
        union all select 'priority', priority::text, null, null, status, sla_due_at, created_at, resolved_at from c
        union all select 'source', source::text, null, null, status, sla_due_at, created_at, resolved_at from c
        union all select 'department', d.id::text, d.name_en, d.name_hi, c.status, c.sla_due_at, c.created_at, c.resolved_at from c join departments d on d.id = c.department_id
        union all select 'ward', w.id::text, w.name_en, w.name_hi, c.status, c.sla_due_at, c.created_at, c.resolved_at from c join wards w on w.id = c.ward_id
        union all select 'category', k.id::text, k.name_en, k.name_hi, c.status, c.sla_due_at, c.created_at, c.resolved_at from c join categories k on k.id = c.category_id
        union all select 'assignee', m.user_id::text, m.full_name, m.full_name, c.status, c.sla_due_at, c.created_at, c.resolved_at from c join members m on m.user_id = c.assignee_id
      ) u group by dim, k, en, hi
    ) g group by dim
  ) z), '{}'::jsonb);
end $function$;
grant execute on function public.dashboard_breakdown(integer, uuid) to authenticated;
