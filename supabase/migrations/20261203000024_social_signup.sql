-- 소셜 로그인(카카오) 가입 지원
-- 카카오 가입자는 이메일이 없고, 닉네임이 user_metadata의 다른 키(name 등)로 오기도 합니다.
-- 닉네임 후보: nickname → name → preferred_username → full_name → 이메일 앞부분 → 'user' + 아이디 앞 4자리
create or replace function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  m      jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_nick text;
begin
  v_nick := left(btrim(coalesce(
    nullif(btrim(m ->> 'nickname'), ''),
    nullif(btrim(m ->> 'name'), ''),
    nullif(btrim(m ->> 'preferred_username'), ''),
    nullif(btrim(m ->> 'full_name'), ''),
    split_part(coalesce(new.email, ''), '@', 1)
  )), 20);
  if v_nick is null or char_length(v_nick) < 2 then
    v_nick := 'user' || substr(new.id::text, 1, 4);
  end if;
  insert into public.profiles (id, nickname) values (new.id, v_nick);
  return new;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.run_retention() from authenticated;
