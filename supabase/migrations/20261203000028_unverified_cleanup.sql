-- 메일 인증을 하지 않은 계정 정리: 가입 3일이 지나도 한 번도 로그인하지 않은 계정은 자동 삭제
-- (관리자 가입자 목록에는 '미인증만' 필터 추가)

-- ── 가입자 목록: 미인증만 보기 ───────────────────────────────────────────
drop function if exists public.admin_list_users(text, integer, integer);
drop function if exists public.admin_list_users(text, integer, integer, boolean);
create function public.admin_list_users(p_query text default null, p_limit integer default 30, p_offset integer default 0,
                                        p_unverified boolean default false)
returns table (id uuid, email text, nickname text, character_name text, home_world text,
               created_at timestamptz, last_sign_in_at timestamptz, email_confirmed_at timestamptz,
               party_count bigint, owned_party_count bigint, is_admin boolean, banned_until timestamptz,
               total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_q text := nullif(btrim(coalesce(p_query, '')), '');
begin
  perform private.require_platform_admin();
  return query
  select p.id, u.email::text, p.nickname, p.character_name, p.home_world,
         p.created_at, u.last_sign_in_at, u.email_confirmed_at,
         (select count(*) from public.party_members m where m.user_id = p.id),
         (select count(*) from public.party_members m where m.user_id = p.id and m.role = 'OWNER'),
         exists (select 1 from public.platform_admins a where a.user_id = p.id),
         case when u.banned_until > now() then u.banned_until end,
         count(*) over ()
    from public.profiles p join auth.users u on u.id = p.id
   where (not p_unverified or u.email_confirmed_at is null)
     and (v_q is null
      or p.nickname ilike '%' || v_q || '%'
      or u.email ilike '%' || v_q || '%'
      or p.character_name ilike '%' || v_q || '%')
   order by p.created_at desc, p.id
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

-- ── 보관 정책: 미인증 계정 자동 삭제 추가 ────────────────────────────────
create or replace function public.run_retention() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_parties integer; v_reports integer; v_announcements integer; v_inquiries integer; v_unverified integer;
  v_p record;
begin
  -- 삭제 유예가 끝난 공대
  for v_p in select id, name from public.parties where deletion_scheduled_at <= now() loop
    perform private.write_audit(null, 'party.purged', 'party', v_p.id::text, jsonb_build_object('name', v_p.name), null);
  end loop;
  delete from public.parties where deletion_scheduled_at <= now();
  get diagnostics v_parties = row_count;

  -- 처리 완료 후 1년이 지난 신고 (보관 연장 표시가 없는 것)
  delete from public.platform_reports
   where status in ('RESOLVED', 'DISMISSED') and not retention_hold and resolved_at < now() - interval '1 year';
  get diagnostics v_reports = row_count;

  -- 삭제 후 30일이 지난 공지
  delete from public.announcements where deleted_at < now() - interval '30 days';
  get diagnostics v_announcements = row_count;

  -- 답변 완료·종료 후 1년이 지난 문의
  delete from public.inquiries where resolved_at < now() - interval '1 year';
  get diagnostics v_inquiries = row_count;

  -- 가입 3일이 지나도 메일 인증도 로그인도 한 적 없는 계정 (운영자와 정지된 계정은 제외)
  delete from auth.users u
   using public.profiles p
   where p.id = u.id and p.created_at < now() - interval '3 days'
     and u.email_confirmed_at is null and u.last_sign_in_at is null
     and (u.banned_until is null or u.banned_until <= now())
     and not exists (select 1 from public.platform_admins a where a.user_id = u.id);
  get diagnostics v_unverified = row_count;

  return jsonb_build_object('parties', v_parties, 'reports', v_reports, 'announcements', v_announcements,
                            'inquiries', v_inquiries, 'unverified', v_unverified);
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text),
  public.list_site_notices(integer, integer), public.get_site_notice(uuid) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.run_retention() from authenticated;
grant execute on function public.run_retention() to service_role;
