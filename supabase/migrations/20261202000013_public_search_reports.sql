-- Phase 3-C: 공개 공대 찾기, 공개 공대 가입 신청, 신고
-- 정책: docs/05-operations-policy.md (직업·시간대로만 검색, 로그인 사용자만, 신고 사유 7가지)

-- ── 공개 공대 검색 ────────────────────────────────────────────────────
-- 공대장 이름과 디스코드 링크는 돌려주지 않습니다. 모집 중인 공대를 먼저, 같은 조건이면 공대원이 많은 순.
create function public.search_public_parties(
  p_jobs text[] default '{}', p_slots text[] default '{}', p_open_only boolean default true,
  p_limit integer default 20, p_offset integer default 0
) returns table (
  id uuid, name text, intro text, type public.party_type, recruit_status public.recruit_status,
  recruiting_jobs text[], active_slots text[], regular_schedule_note text,
  member_count integer, max_members smallint, is_member boolean, has_pending boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  return query
  select p.id, p.name, left(p.intro, 200), p.type, p.recruit_status, p.recruiting_jobs, p.active_slots,
         p.regular_schedule_note,
         (select count(*)::integer from public.party_members m where m.party_id = p.id),
         p.max_members,
         exists (select 1 from public.party_members m where m.party_id = p.id and m.user_id = auth.uid()),
         exists (select 1 from public.party_join_requests r
                  where r.party_id = p.id and r.user_id = auth.uid() and r.status = 'PENDING')
    from public.parties p
   where p.is_public and p.archived_at is null
     and (not p_open_only or p.recruit_status = 'OPEN')
     and (coalesce(cardinality(p_jobs), 0) = 0 or p.recruiting_jobs && p_jobs)
     and (coalesce(cardinality(p_slots), 0) = 0 or p.active_slots && p_slots)
   order by (p.recruit_status = 'OPEN') desc,
            (select count(*) from public.party_members m where m.party_id = p.id) desc, p.created_at desc
   limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0);
end $$;

-- 공개 공대에 초대 링크 없이 가입 신청
create function public.request_join_public(p_party uuid, p_message text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_party public.parties;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into v_party from public.parties where id = p_party and is_public;
  if not found then raise exception 'party not found' using errcode = 'P0002'; end if;
  if v_party.archived_at is not null then raise exception 'party archived' using errcode = 'P0001'; end if;
  if v_party.recruit_status <> 'OPEN' then raise exception 'recruitment closed' using errcode = 'P0001'; end if;
  if exists (select 1 from public.party_members where party_id = p_party and user_id = v_uid) then
    raise exception 'already a member' using errcode = 'P0001';
  end if;
  if (select count(*) from public.party_members where party_id = p_party) >= v_party.max_members then
    raise exception 'party is full' using errcode = 'P0001';
  end if;
  insert into public.party_join_requests (party_id, user_id, message)
  values (p_party, v_uid, left(btrim(p_message), 200))
  returning id into v_id;
  perform private.write_audit(p_party, 'join.request', 'join_request', v_id::text, null,
                              jsonb_build_object('via', 'public_search'));
  return v_id;
end $$;

-- ── 신고 ──────────────────────────────────────────────────────────────
create type public.report_reason as enum
  ('ABUSE', 'SPAM_AD', 'IMPERSONATION', 'PRIVACY', 'SCAM', 'FAKE_ATTENDANCE', 'OTHER');
create type public.report_target as enum ('PARTY', 'MEMBER', 'ANNOUNCEMENT', 'SCHEDULE', 'PROFILE');
create type public.report_status as enum ('OPEN', 'REVIEWING', 'RESOLVED', 'DISMISSED');

create table public.platform_reports (
  id          uuid primary key default gen_random_uuid(),
  reporter_id uuid references public.profiles(id) on delete set null,
  target_type public.report_target not null,
  target_id   uuid not null,
  party_id    uuid references public.parties(id) on delete set null,
  reason      public.report_reason not null,
  detail      text check (char_length(detail) <= 500),
  status      public.report_status not null default 'OPEN',
  created_at  timestamptz not null default now(),
  check (reason <> 'OTHER' or char_length(btrim(coalesce(detail, ''))) > 0)
);
create index platform_reports_target_idx on public.platform_reports (target_type, target_id);
create index platform_reports_reporter_idx on public.platform_reports (reporter_id, created_at desc);
-- 같은 사람이 같은 대상을 처리 전에 다시 신고할 수 없습니다.
create unique index platform_reports_dedupe on public.platform_reports (reporter_id, target_type, target_id)
  where status in ('OPEN', 'REVIEWING');

alter table public.platform_reports enable row level security;
grant select on public.platform_reports to authenticated;
-- 신고 내용은 플랫폼 관리자만 봅니다. 신고자의 신원은 피신고자에게 드러나지 않습니다.
create policy platform_reports_select on public.platform_reports for select to authenticated
  using (private.is_platform_admin());

create function public.submit_report(p_type public.report_target, p_target uuid, p_reason public.report_reason,
                                     p_detail text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_party uuid;
  v_ok boolean := false;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_reason = 'OTHER' and btrim(coalesce(p_detail, '')) = '' then
    raise exception 'detail required' using errcode = '22023';
  end if;
  if (select count(*) from public.platform_reports where reporter_id = v_uid and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'too many reports' using errcode = 'P0001';
  end if;

  if p_type = 'PARTY' then
    select id into v_party from public.parties where id = p_target;
    v_ok := v_party is not null and (private.is_party_member(v_party)
              or exists (select 1 from public.parties where id = p_target and is_public));
  elsif p_type in ('MEMBER', 'PROFILE') then
    if p_target = v_uid then raise exception 'cannot report self' using errcode = 'P0001'; end if;
    v_ok := exists (select 1 from public.profiles where id = p_target) and private.shares_party_with(p_target);
    select m1.party_id into v_party from public.party_members m1
      join public.party_members m2 on m2.party_id = m1.party_id
     where m1.user_id = v_uid and m2.user_id = p_target limit 1;
  elsif p_type = 'ANNOUNCEMENT' then
    select party_id into v_party from public.announcements where id = p_target;
    v_ok := v_party is not null and private.is_party_member(v_party);
  elsif p_type = 'SCHEDULE' then
    select party_id into v_party from public.schedules where id = p_target;
    v_ok := v_party is not null and private.is_party_member(v_party);
  end if;
  if not v_ok then raise exception 'target not found' using errcode = 'P0002'; end if;

  insert into public.platform_reports (reporter_id, target_type, target_id, party_id, reason, detail)
  values (v_uid, p_type, p_target, v_party, p_reason, nullif(btrim(p_detail), ''))
  returning id into v_id;   -- 중복이면 23505
  return v_id;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
