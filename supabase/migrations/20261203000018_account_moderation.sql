-- 본인 계정 탈퇴, 신고 처리, 계정 일시 정지, 공대 공개 해제

-- ── 본인 탈퇴 ─────────────────────────────────────────────────────────
-- 닉네임을 한 번 더 받아 실수를 막습니다. 공대장은 먼저 공대장을 넘기거나 혼자인 공대는 자동으로 삭제됩니다.
create function public.delete_my_account(p_confirm text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_nick text;
  v_party record;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if exists (select 1 from public.platform_admins where user_id = v_uid) then
    raise exception 'admin cannot self delete' using errcode = 'P0001';
  end if;
  select nickname into v_nick from public.profiles where id = v_uid;
  if not found then raise exception 'user not found' using errcode = 'P0002'; end if;
  if btrim(coalesce(p_confirm, '')) <> v_nick then raise exception 'confirmation mismatch' using errcode = '22023'; end if;

  for v_party in select party_id from public.party_members where user_id = v_uid and role = 'OWNER' loop
    if exists (select 1 from public.party_members where party_id = v_party.party_id and user_id <> v_uid) then
      raise exception 'owner must transfer ownership' using errcode = 'P0001';
    end if;
    delete from public.parties where id = v_party.party_id;
  end loop;

  delete from auth.users where id = v_uid;
end $$;

-- ── 가입자 목록에 정지 상태 추가 ───────────────────────────────────────
drop function if exists public.admin_list_users(text, integer, integer);
create function public.admin_list_users(p_query text default null, p_limit integer default 30, p_offset integer default 0)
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
   where v_q is null
      or p.nickname ilike '%' || v_q || '%'
      or u.email ilike '%' || v_q || '%'
      or p.character_name ilike '%' || v_q || '%'
   order by p.created_at desc, p.id
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

-- ── 일시 정지 / 해제 ───────────────────────────────────────────────────
-- 로그인과 토큰 갱신이 막힙니다. 이미 발급된 접속 토큰은 최대 1시간 안에 만료됩니다.
create function public.admin_set_suspension(p_user uuid, p_suspend boolean, p_days integer, p_reason text)
returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_nick text;
  v_until timestamptz;
begin
  perform private.require_platform_admin();
  if p_user = auth.uid() then raise exception 'cannot delete yourself' using errcode = 'P0001'; end if;
  if exists (select 1 from public.platform_admins where user_id = p_user) then
    raise exception 'cannot delete an admin' using errcode = 'P0001';
  end if;
  select nickname into v_nick from public.profiles where id = p_user;
  if not found then raise exception 'user not found' using errcode = 'P0002'; end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'reason required' using errcode = '22023'; end if;

  if p_suspend then
    if p_days is not null and (p_days < 1 or p_days > 3650) then raise exception 'invalid days' using errcode = '22023'; end if;
    v_until := now() + make_interval(days => coalesce(p_days, 36500));
  end if;
  update auth.users set banned_until = v_until where id = p_user;

  perform private.write_audit(null, case when p_suspend then 'admin.user_suspend' else 'admin.user_unsuspend' end,
    'user', p_user::text, jsonb_build_object('nickname', v_nick),
    jsonb_build_object('reason', left(btrim(p_reason), 200), 'until', v_until));
  return v_until;
end $$;

-- ── 신고 목록·처리 ─────────────────────────────────────────────────────
create function public.admin_list_reports(p_status public.report_status default null, p_limit integer default 30, p_offset integer default 0)
returns table (id uuid, target_type public.report_target, target_id uuid, party_id uuid, party_name text,
               target_user_id uuid, target_label text, reporter_nickname text, reason public.report_reason,
               detail text, status public.report_status, created_at timestamptz,
               same_target_count bigint, target_banned boolean, party_is_public boolean, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return query
  select r.id, r.target_type, r.target_id, r.party_id, pt.name,
         case when r.target_type in ('MEMBER', 'PROFILE') then r.target_id end,
         case r.target_type
           when 'MEMBER' then (select pf.nickname from public.profiles pf where pf.id = r.target_id)
           when 'PROFILE' then (select pf.nickname from public.profiles pf where pf.id = r.target_id)
           when 'PARTY' then (select px.name from public.parties px where px.id = r.target_id)
           when 'ANNOUNCEMENT' then (select an.title from public.announcements an where an.id = r.target_id)
           when 'SCHEDULE' then (select sc.title from public.schedules sc where sc.id = r.target_id)
         end,
         rp.nickname, r.reason, r.detail, r.status, r.created_at,
         (select count(*) from public.platform_reports x where x.target_type = r.target_type and x.target_id = r.target_id),
         (r.target_type in ('MEMBER', 'PROFILE')
            and exists (select 1 from auth.users u where u.id = r.target_id and u.banned_until > now())),
         case when r.target_type = 'PARTY' then (select px.is_public from public.parties px where px.id = r.target_id) end,
         count(*) over ()
    from public.platform_reports r
    left join public.profiles rp on rp.id = r.reporter_id
    left join public.parties pt on pt.id = r.party_id
   where p_status is null or r.status = p_status
   order by (r.status in ('OPEN', 'REVIEWING')) desc, r.created_at desc, r.id
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

-- 같은 대상에 대한 처리 전 신고를 한꺼번에 같은 상태로 바꿉니다.
create function public.admin_set_report_status(p_report uuid, p_status public.report_status, p_note text default null)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_rep public.platform_reports;
  v_count integer;
  v_label text;
begin
  perform private.require_platform_admin();
  select * into v_rep from public.platform_reports where id = p_report;
  if not found then raise exception 'report not found' using errcode = 'P0002'; end if;
  if p_status = 'OPEN' then raise exception 'invalid status' using errcode = '22023'; end if;

  update public.platform_reports set status = p_status
   where target_type = v_rep.target_type and target_id = v_rep.target_id and status in ('OPEN', 'REVIEWING');
  get diagnostics v_count = row_count;

  v_label := coalesce(
    (select nickname from public.profiles where id = v_rep.target_id and v_rep.target_type in ('MEMBER', 'PROFILE')),
    (select name from public.parties where id = v_rep.target_id and v_rep.target_type = 'PARTY'),
    v_rep.target_type::text);
  perform private.write_audit(null, 'admin.report_status', 'report', p_report::text,
    jsonb_build_object('label', v_label, 'target_type', v_rep.target_type),
    jsonb_build_object('status', p_status, 'reason', left(btrim(coalesce(p_note, '')), 200), 'count', v_count));
  return v_count;
end $$;

-- ── 공대 공개 해제 ─────────────────────────────────────────────────────
create function public.admin_hide_party(p_party uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  perform private.require_platform_admin();
  if char_length(btrim(coalesce(p_reason, ''))) < 2 then raise exception 'reason required' using errcode = '22023'; end if;
  select name into v_name from public.parties where id = p_party;
  if not found then raise exception 'party not found' using errcode = 'P0002'; end if;
  update public.parties set is_public = false where id = p_party;
  perform private.write_audit(null, 'admin.party_hide', 'party', p_party::text,
    jsonb_build_object('label', v_name), jsonb_build_object('reason', left(btrim(p_reason), 200)));
end $$;

revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text) from authenticated;
