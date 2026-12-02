-- 플랫폼 관리자 화면: 가입자 목록 조회, 강제 탈퇴, 처리 기록
-- 관리자 지정은 SQL Editor에서만 합니다. (화면에서 관리자를 늘릴 수 없음)
--   insert into public.platform_admins (user_id)
--   select id from auth.users where email = '내 이메일';

-- 내가 관리자인지 (메뉴 노출용. 실제 권한 검사는 각 함수에서 다시 합니다)
create or replace function public.am_i_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select private.is_platform_admin()
$$;

create or replace function private.require_platform_admin() returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not private.is_platform_admin() then raise exception 'forbidden' using errcode = '42501'; end if;
end $$;

-- 한눈에 보는 숫자
create or replace function public.admin_overview()
returns table (total_users bigint, new_users_7d bigint, active_parties bigint, open_reports bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return query select
    (select count(*) from public.profiles),
    (select count(*) from public.profiles where created_at >= now() - interval '7 days'),
    (select count(*) from public.parties where archived_at is null),
    (select count(*) from public.platform_reports where status in ('OPEN', 'REVIEWING'));
end $$;

-- 가입자 목록: 닉네임·이메일·캐릭터명으로 검색, 최근 가입순
create or replace function public.admin_list_users(p_query text default null, p_limit integer default 30, p_offset integer default 0)
returns table (id uuid, email text, nickname text, character_name text, home_world text,
               created_at timestamptz, last_sign_in_at timestamptz, email_confirmed_at timestamptz,
               party_count bigint, owned_party_count bigint, is_admin boolean, total_count bigint)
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
         count(*) over ()
    from public.profiles p join auth.users u on u.id = p.id
   where v_q is null
      or p.nickname ilike '%' || v_q || '%'
      or u.email ilike '%' || v_q || '%'
      or p.character_name ilike '%' || v_q || '%'
   order by p.created_at desc, p.id
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

-- 강제 탈퇴
-- 1) 공대장인 공대는 부공대장 → 공대원 순(먼저 들어온 사람)으로 위임하고, 혼자인 공대는 삭제합니다.
-- 2) auth.users를 지우면 프로필·공대 소속·참석 응답·알림이 함께 지워집니다.
-- 처리 기록에는 이메일을 남기지 않습니다. (탈퇴 후 개인정보 보관 최소화)
create or replace function public.admin_delete_user(p_user uuid, p_reason text)
returns table (transferred integer, deleted_parties integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_nick text;
  v_party record;
  v_next uuid;
  v_transferred integer := 0;
  v_deleted integer := 0;
begin
  perform private.require_platform_admin();
  if p_user = auth.uid() then raise exception 'cannot delete yourself' using errcode = 'P0001'; end if;
  if exists (select 1 from public.platform_admins where user_id = p_user) then
    raise exception 'cannot delete an admin' using errcode = 'P0001';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then
    raise exception 'reason required' using errcode = '22023';
  end if;
  select nickname into v_nick from public.profiles where id = p_user;
  if not found then raise exception 'user not found' using errcode = 'P0002'; end if;

  for v_party in select party_id from public.party_members where user_id = p_user and role = 'OWNER' loop
    select m.user_id into v_next from public.party_members m
     where m.party_id = v_party.party_id and m.user_id <> p_user
     order by (m.role = 'SUB_LEADER') desc, m.joined_at, m.id
     limit 1;
    if v_next is null then
      delete from public.parties where id = v_party.party_id;
      v_deleted := v_deleted + 1;
    else
      update public.party_members set role = 'MEMBER' where party_id = v_party.party_id and user_id = p_user;
      update public.party_members set role = 'OWNER' where party_id = v_party.party_id and user_id = v_next;
      perform private.write_audit(v_party.party_id, 'party.transfer', 'party', v_party.party_id::text,
        jsonb_build_object('owner', p_user), jsonb_build_object('owner', v_next, 'by', 'platform_admin'));
      v_transferred := v_transferred + 1;
    end if;
  end loop;

  perform private.write_audit(null, 'admin.user_delete', 'user', p_user::text,
    jsonb_build_object('nickname', v_nick),
    jsonb_build_object('reason', left(btrim(p_reason), 200), 'transferred', v_transferred, 'deleted_parties', v_deleted));

  delete from auth.users where id = p_user;
  return query select v_transferred, v_deleted;
end $$;

-- 관리자 처리 기록 (공대에 속하지 않은 admin.* 기록)
create or replace function public.admin_list_actions(p_limit integer default 20)
returns table (id bigint, action text, target_id text, actor_nickname text, before jsonb, after jsonb, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return query
  select a.id, a.action, a.target_id, p.nickname, a.before, a.after, a.created_at
    from public.audit_logs a left join public.profiles p on p.id = a.actor_id
   where a.party_id is null and a.action like 'admin.%'
   order by a.id desc
   limit least(greatest(p_limit, 1), 100);
end $$;

revoke execute on function private.require_platform_admin() from public, anon, authenticated;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text) from authenticated;
