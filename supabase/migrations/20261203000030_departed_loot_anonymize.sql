-- 탈퇴한 사용자의 장비 분배 기록: 받은 사람 이름을 지우고 기록만 공대에 남깁니다.
-- (참석 기록은 retention 마이그레이션에서 이미 같은 방식으로 익명화합니다.)

create or replace function private.anonymize_loot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.loot_records set recipient_name = '탈퇴한 공대원' where recipient_user_id = old.id;
  return old;
end $$;

drop trigger if exists profiles_anonymize_loot on public.profiles;
create trigger profiles_anonymize_loot before delete on public.profiles
  for each row execute function private.anonymize_loot();

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text),
  public.list_site_notices(integer, integer), public.get_site_notice(uuid) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.run_retention() from authenticated;
grant execute on function public.run_retention() to service_role;
