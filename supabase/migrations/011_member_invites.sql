-- 011: track who has been invited by email and has not yet set a password (shown as "Invite pending" in Team).
alter table public.members add column if not exists invite_pending boolean not null default false, add column if not exists invited_at timestamptz;
create or replace function public.member_password_changed()
 returns void language sql security definer set search_path to 'public' as $function$
  update members set must_change_password = false, invite_pending = false where user_id = auth.uid();
$function$;
