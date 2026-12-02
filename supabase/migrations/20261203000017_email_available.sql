-- 가입 화면의 이메일 중복 확인
-- 인증을 마친 계정이 있을 때만 "사용 중"으로 봅니다. (인증 전 계정은 같은 이메일로 다시 가입하면 인증 메일이 다시 갑니다)
-- 누구나 이메일 가입 여부를 알아낼 수 있게 되므로, 분당 호출 수를 전체 합계로 제한합니다.
create table if not exists private.email_check_log (at timestamptz not null default now());
alter table private.email_check_log enable row level security; -- 보안 함수 안에서만 쓰는 테이블
create index if not exists email_check_log_at_idx on private.email_check_log (at);

create or replace function public.email_available(p_email text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'invalid email' using errcode = '22023';
  end if;

  delete from private.email_check_log where at < now() - interval '1 minute';
  if (select count(*) from private.email_check_log) >= 60 then
    raise exception 'too many email checks' using errcode = 'P0001';
  end if;
  insert into private.email_check_log default values;

  return not exists (
    select 1 from auth.users u where lower(u.email) = v_email and u.email_confirmed_at is not null
  );
end $$;

revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
-- 로그인 전에 쓰는 함수는 이것 하나뿐입니다.
grant execute on function public.email_available(text) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text) from authenticated;
