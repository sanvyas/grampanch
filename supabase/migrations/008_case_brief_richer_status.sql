-- 008: richer case brief for the voice agent (status check): the caller's own description,
-- location, recent public progress notes, ETA and an overdue flag. Additive: existing keys unchanged.
create or replace function app.case_brief(c cases, dup boolean default false)
 returns jsonb language plpgsql stable security definer set search_path to 'public' as $function$
declare cat categories; dep departments; a members; last_pub text; prog jsonb; overdue boolean;
begin
  select * into cat from categories where id = c.category_id;
  select * into dep from departments where id = c.department_id;
  select * into a from members where user_id = c.assignee_id;
  select note into last_pub from case_events where case_id = c.id and visibility = 'public' and note is not null order by created_at desc limit 1;
  select coalesce(jsonb_agg(jsonb_build_object('on', to_char(x.created_at at time zone 'Asia/Kolkata','DD Mon YYYY'), 'note', x.note) order by x.created_at desc), '[]'::jsonb)
    into prog from (select created_at, note from case_events where case_id = c.id and visibility = 'public' and event_type <> 'created' and note is not null and btrim(note) <> '' order by created_at desc limit 3) x;
  overdue := c.status in ('new','assigned','in_progress') and c.sla_due_at is not null and c.sla_due_at < now();
  return jsonb_build_object(
    'case_no', c.case_no,
    'case_no_spoken', array_to_string(regexp_split_to_array(c.case_no::text, ''), ' '),
    'duplicate', dup,
    'status', c.status,
    'status_en', case c.status when 'new' then 'Registered, waiting to be assigned' when 'assigned' then 'Assigned to an officer' when 'in_progress' then 'Work is in progress' when 'resolved' then 'Resolved' else 'Closed' end,
    'status_hi', case c.status when 'new' then 'दर्ज हो गई है, जल्द अधिकारी को सौंपी जाएगी' when 'assigned' then 'अधिकारी को सौंप दी गई है' when 'in_progress' then 'काम चल रहा है' when 'resolved' then 'समाधान हो गया है' else 'बंद कर दी गई है' end,
    'title', c.title,
    'description', left(coalesce(c.description, c.title), 300),
    'location', c.location_text,
    'category_en', cat.name_en, 'category_hi', cat.name_hi,
    'department_en', dep.name_en, 'department_hi', dep.name_hi,
    'priority', c.priority,
    'assigned_to', nullif(split_part(coalesce(a.full_name,''), ' ', 1), ''),
    'expected_by', to_char(c.sla_due_at at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
    'eta', to_char(c.sla_due_at at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
    'overdue', overdue,
    'created_on', to_char(c.created_at at time zone 'Asia/Kolkata', 'DD Mon YYYY'),
    'last_update', last_pub,
    'progress', prog,
    'resolution_note', c.resolution_note
  );
end $function$;
