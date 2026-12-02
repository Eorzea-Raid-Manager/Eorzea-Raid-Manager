-- 공대 삭제 유예(3일), 공대 보관 해제, 데이터 보관 정책(운영 정책 5장)

-- ── 공대 삭제 예약 ─────────────────────────────────────────────────────
-- 삭제를 요청하면 3일 동안 공대가 보관 상태(읽기 전용)가 되고, 그 안에 취소할 수 있습니다.
alter table public.parties add column deletion_scheduled_at timestamptz;
alter table public.parties add column archived_for_deletion boolean not null default false;

create function public.request_party_deletion(p_party uuid, p_confirm text) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare
  v_party public.parties;
  v_at timestamptz := now() + interval '3 days';
begin
  if not private.is_party_owner(p_party) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_party from public.parties where id = p_party;
  if v_party.deletion_scheduled_at is not null then raise exception 'deletion already scheduled' using errcode = 'P0001'; end if;
  if btrim(coalesce(p_confirm, '')) <> v_party.name then raise exception 'confirmation mismatch' using errcode = '22023'; end if;
  update public.parties
     set deletion_scheduled_at = v_at, archived_for_deletion = (archived_at is null), archived_at = coalesce(archived_at, now()),
         is_public = false
   where id = p_party;
  perform private.write_audit(p_party, 'party.delete_request', 'party', p_party::text, null, jsonb_build_object('scheduled_at', v_at));
  perform private.notify_members(p_party, auth.uid(), 'ANNOUNCEMENT', '공대 삭제가 예약됐어요',
    v_party.name || ' 공대가 3일 뒤 삭제될 예정이에요. 공대장이 그 전에 취소할 수 있어요.', '/parties/' || p_party);
  return v_at;
end $$;

create function public.cancel_party_deletion(p_party uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_party public.parties;
begin
  if not private.is_party_owner(p_party) then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_party from public.parties where id = p_party;
  if v_party.deletion_scheduled_at is null then raise exception 'no deletion scheduled' using errcode = 'P0001'; end if;
  update public.parties
     set deletion_scheduled_at = null,
         archived_at = case when archived_for_deletion then null else archived_at end,
         archived_for_deletion = false
   where id = p_party;
  perform private.write_audit(p_party, 'party.delete_cancel', 'party', p_party::text, null, null);
  perform private.notify_members(p_party, auth.uid(), 'ANNOUNCEMENT', '공대 삭제가 취소됐어요',
    v_party.name || ' 공대 삭제가 취소됐어요.', '/parties/' || p_party);
end $$;

-- ── 공대 보관 켜기/끄기 ────────────────────────────────────────────────
create function public.unarchive_party(p_party uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_party_owner(p_party) then raise exception 'forbidden' using errcode = '42501'; end if;
  if exists (select 1 from public.parties where id = p_party and deletion_scheduled_at is not null) then
    raise exception 'party pending deletion' using errcode = 'P0001';
  end if;
  update public.parties set archived_at = null where id = p_party and archived_at is not null;
  perform private.write_audit(p_party, 'party.unarchive', 'party', p_party::text, null, null);
end $$;

-- ── 신고 기록: 처리 후 1년 보관 (법적 요구 시 보관 연장) ────────────────
alter table public.platform_reports add column resolved_at timestamptz;
alter table public.platform_reports add column retention_hold boolean not null default false;
update public.platform_reports set resolved_at = created_at where status in ('RESOLVED', 'DISMISSED');
create index platform_reports_resolved_idx on public.platform_reports (resolved_at) where resolved_at is not null;

create or replace function public.admin_set_report_status(p_report uuid, p_status public.report_status, p_note text default null)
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

  update public.platform_reports set status = p_status, resolved_at = case when p_status in ('RESOLVED', 'DISMISSED') then now() else null end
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

-- 보관 연장(법적 요구 등)을 켜면 1년이 지나도 삭제하지 않습니다.
create function public.admin_set_report_hold(p_report uuid, p_hold boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  update public.platform_reports set retention_hold = p_hold where id = p_report;
  if not found then raise exception 'report not found' using errcode = 'P0002'; end if;
  perform private.write_audit(null, 'admin.report_hold', 'report', p_report::text, null, jsonb_build_object('hold', p_hold));
end $$;

-- ── 삭제된 공지: 30일 뒤 완전 삭제 ─────────────────────────────────────
alter table public.announcements add column deleted_at timestamptz;
create index announcements_deleted_idx on public.announcements (deleted_at) where deleted_at is not null;
drop policy announcements_select on public.announcements;
create policy announcements_select on public.announcements for select to authenticated
  using ((deleted_at is null and private.is_party_member(party_id)) or private.is_platform_admin());

create or replace function public.save_announcement(
  p_party uuid, p_id uuid, p_title text, p_body text, p_pinned boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_id;
begin
  perform private.assert_can(p_party, 'ANNOUNCE');
  if p_pinned and (select count(*) from public.announcements
                    where party_id = p_party and is_pinned and deleted_at is null and id is distinct from p_id) >= 3 then
    raise exception 'pin limit reached' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into public.announcements (party_id, title, body, is_pinned, created_by)
    values (p_party, btrim(p_title), btrim(p_body), p_pinned, auth.uid())
    returning id into v_id;
  else
    update public.announcements set title = btrim(p_title), body = btrim(p_body), is_pinned = p_pinned
     where id = p_id and party_id = p_party and deleted_at is null;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.set_announcement_pinned(p_id uuid, p_pinned boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.announcements;
begin
  select * into a from public.announcements where id = p_id and deleted_at is null;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(a.party_id, 'ANNOUNCE');
  if p_pinned and not a.is_pinned and (select count(*) from public.announcements
                                        where party_id = a.party_id and is_pinned and deleted_at is null) >= 3 then
    raise exception 'pin limit reached' using errcode = 'P0001';
  end if;
  update public.announcements set is_pinned = p_pinned where id = p_id;
end $$;

create or replace function public.delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.announcements;
begin
  select * into a from public.announcements where id = p_id and deleted_at is null;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(a.party_id, 'ANNOUNCE');
  -- 바로 지우지 않고 숨깁니다. 30일이 지나면 운영 정리 작업이 완전히 삭제합니다.
  update public.announcements set deleted_at = now(), is_pinned = false where id = p_id;
end $$;

-- ── 탈퇴한 사용자의 참석 기록: 익명화해서 통계에 남김 ──────────────────
create table public.attendance_departed (
  id          bigint generated always as identity primary key,
  party_id    uuid not null references public.parties(id) on delete cascade,
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  status      public.attendance_status not null
);
create index attendance_departed_party_idx on public.attendance_departed (party_id, schedule_id);
alter table public.attendance_departed enable row level security; -- 직접 조회 불가, 통계 함수에서만 사용

create function private.anonymize_attendance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.attendance_departed (party_id, schedule_id, status)
  select a.party_id, a.schedule_id, a.status
    from public.schedule_attendance a join public.schedules s on s.id = a.schedule_id
   where a.user_id = old.id and not s.is_cancelled and s.end_at < now();
  return old;
end $$;
create trigger profiles_anonymize_attendance before delete on public.profiles
  for each row execute function private.anonymize_attendance();

create or replace function public.party_stats(p_party uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_result jsonb;
begin
  if not private.is_party_member(p_party) and not private.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with s as (
    select id, start_at from public.schedules
     where party_id = p_party and not is_cancelled and end_at < now()
       and start_at >= p_from and start_at < p_to),
  exp as (
    select m.user_id, s.id as sid, s.start_at
      from public.party_members m join s on s.start_at >= m.joined_at
     where m.party_id = p_party),
  att as (
    select e.user_id, e.sid, e.start_at, coalesce(a.status, 'PENDING'::public.attendance_status) as status
      from exp e left join public.schedule_attendance a on a.schedule_id = e.sid and a.user_id = e.user_id),
  gone as (
    select d.status, s.start_at, s.id as sid
      from public.attendance_departed d join s on s.id = d.schedule_id
     where d.party_id = p_party),
  per_member as (
    select m.user_id, p.nickname,
           count(*) filter (where att.status = 'AVAILABLE')   as available,
           count(*) filter (where att.status = 'PARTIAL')     as partial,
           count(*) filter (where att.status = 'UNAVAILABLE') as unavailable,
           count(*) filter (where att.status = 'PENDING')     as pending,
           count(att.sid) as total
      from public.party_members m
      join public.profiles p on p.id = m.user_id
      left join att on att.user_id = m.user_id
     where m.party_id = p_party
     group by m.user_id, p.nickname),
  all_att as (
    select sid, start_at, status from att
    union all
    select sid, start_at, status from gone),
  monthly as (
    select to_char(start_at at time zone 'Asia/Seoul', 'YYYY-MM') as month,
           count(distinct sid) as schedules,
           count(*) filter (where status in ('AVAILABLE', 'PARTIAL')) as attended,
           count(*) as expected
      from all_att group by 1)
  select jsonb_build_object(
    'schedules_total', (select count(*) from s),
    'schedules_cancelled', (select count(*) from public.schedules
                             where party_id = p_party and is_cancelled and start_at >= p_from and start_at < p_to),
    'attempts_total', (select count(*) from public.raid_attempts
                        where party_id = p_party and attempted_at >= p_from and attempted_at < p_to),
    'attempts_clear', (select count(*) from public.raid_attempts
                        where party_id = p_party and result = 'CLEAR' and attempted_at >= p_from and attempted_at < p_to),
    'clears', (select count(*) from public.raid_progress
                where party_id = p_party and status = 'CLEAR' and cleared_at >= p_from and cleared_at < p_to),
    'attended', (select coalesce(sum(available + partial), 0) from per_member)
              + (select count(*) from gone where status in ('AVAILABLE', 'PARTIAL')),
    'expected', (select coalesce(sum(total), 0) from per_member) + (select count(*) from gone),
    'members', coalesce((select jsonb_agg(jsonb_build_object(
        'user_id', user_id, 'nickname', nickname, 'available', available, 'partial', partial,
        'unavailable', unavailable, 'pending', pending, 'total', total,
        'rate', case when total = 0 then null else round((available + partial)::numeric / total, 4) end)
        order by nickname) from per_member), '[]'::jsonb),
    'monthly', coalesce((select jsonb_agg(jsonb_build_object(
        'month', month, 'schedules', schedules,
        'rate', case when expected = 0 then null else round(attended::numeric / expected, 4) end)
        order by month) from monthly), '[]'::jsonb)
  ) into v_result;
  return v_result;
end $$;

-- ── 정기 정리 ──────────────────────────────────────────────────────────
-- 하루 한 번 실행합니다. (pg_cron이 있으면 아래에서 자동 등록, 없으면 Supabase Edge Function 등으로 호출)
create function public.run_retention() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_parties integer; v_reports integer; v_announcements integer;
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

  return jsonb_build_object('parties', v_parties, 'reports', v_reports, 'announcements', v_announcements);
end $$;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('eorzea-retention', '17 18 * * *', 'select public.run_retention()'); -- 매일 03:17(서울)
  end if;
exception when others then
  raise notice 'pg_cron 등록을 건너뜁니다: %', sqlerrm;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.run_retention() from authenticated;
grant execute on function public.run_retention() to service_role;
