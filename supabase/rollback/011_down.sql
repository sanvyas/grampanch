create or replace function public.member_password_changed()
 returns void language sql security definer set search_path to 'public' as $function$
  update members set must_change_password = false where user_id = auth.uid();
$function$;
alter table public.members drop column if exists invite_pending, drop column if exists invited_at;
