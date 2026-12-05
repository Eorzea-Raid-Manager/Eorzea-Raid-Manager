-- 준비 확인 보내기: 공대장·참석 관리 권한자가 아직 응답하지 않은 공대원에게 알림을 한 번에 보냅니다.
-- 알림은 기존 '참석 응답 알림'(ATTENDANCE_REMINDER)으로 들어가므로, 알림 설정에서 끈 사람에게는 가지 않고
-- 디스코드 개인 알림(DM)을 연동한 사람에게는 DM으로도 갑니다.

-- 일정마다 마지막 전송 시각을 남겨 연속 전송을 막습니다. (1시간에 한 번)
create table public.ready_check_log (
  id          uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedules (id) on delete cascade,
  party_id    uuid not null references public.parties (id) on delete cascade,
  sent_by     uuid references public.profiles (id) on delete set null,
  sent_at     timestamptz not null default now(),
  pending     smallint not null,   -- 보낼 때 응답이 없던 사람 수
  notified    smallint not null    -- 실제로 알림이 만들어진 사람 수 (알림을 끈 사람은 빠집니다)
);
create index ready_check_log_schedule_idx on public.ready_check_log (schedule_id, sent_at desc);

alter table public.ready_check_log enable row level security;
revoke all on public.ready_check_log from anon, authenticated;
grant select on public.ready_check_log to authenticated;
-- 전송 가능 여부를 화면에 보여 주기 위해 같은 권한을 가진 사람만 읽습니다.
create policy ready_check_log_select on public.ready_check_log for select to authenticated
  using (private.has_party_permission(party_id, 'ATTENDANCE_MANAGE'));

-- 보낸 사람 수를 돌려줍니다: pending_count(응답 없던 사람), notified_count(알림이 만들어진 사람)
create function public.send_ready_check(p_schedule uuid)
returns table (pending_count integer, notified_count integer)
language plpgsql security definer set search_path = '' as $$
declare
  s public.schedules;
  v_targets uuid[];
  v_pending integer;
  v_notified integer;
begin
  select * into s from public.schedules where id = p_schedule;
  if not found then raise exception 'schedule not found' using errcode = 'P0002'; end if;
  perform private.assert_can(s.party_id, 'ATTENDANCE_MANAGE');
  if s.is_cancelled then raise exception 'schedule cancelled' using errcode = 'P0001'; end if;
  if s.end_at <= now() then raise exception 'schedule ended' using errcode = 'P0001'; end if;
  if s.attendance_deadline is not null and s.attendance_deadline <= now() then
    raise exception 'attendance closed' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.ready_check_log l where l.schedule_id = s.id and l.sent_at > now() - interval '1 hour') then
    raise exception 'too many ready checks' using errcode = 'P0001';
  end if;

  -- 아직 응답하지 않은 공대원(보낸 사람 제외). 일정 이후에 가입한 사람은 대상이 아닙니다.
  select coalesce(array_agg(m.user_id), array[]::uuid[]) into v_targets
    from public.party_members m
   where m.party_id = s.party_id and m.joined_at <= s.start_at and m.user_id <> auth.uid()
     and not exists (select 1 from public.schedule_attendance a
                      where a.schedule_id = s.id and a.user_id = m.user_id and a.status <> 'PENDING');
  v_pending := cardinality(v_targets);

  -- 알림을 끈 사람은 삽입 단계에서 걸러지므로, 실제로 만들어진 행 수가 알림을 받은 사람 수입니다.
  with ins as (
    insert into public.notifications (user_id, party_id, kind, title, body, link)
    select t, s.party_id, 'ATTENDANCE_REMINDER', '준비 확인: ' || left(s.title, 80),
           private.kst(s.start_at) || ' 시작 · 참석 여부를 알려 주세요',
           '/parties/' || s.party_id || '/schedules/' || s.id
      from unnest(v_targets) as t
    returning 1)
  select count(*) into v_notified from ins;

  insert into public.ready_check_log (schedule_id, party_id, sent_by, pending, notified)
  values (s.id, s.party_id, auth.uid(), v_pending, v_notified);
  perform private.write_audit(s.party_id, 'schedule.ready_check', 'schedule', s.id::text, null,
    jsonb_build_object('pending', v_pending, 'notified', v_notified));

  return query select v_pending, v_notified;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text),
  public.list_site_notices(integer, integer), public.get_site_notice(uuid) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.dispatch_claim_dm(integer),
  public.dispatch_report_dm(uuid, boolean, text, boolean), public.run_retention() from authenticated;
grant execute on function public.run_retention(), public.dispatch_claim_dm(integer),
  public.dispatch_report_dm(uuid, boolean, text, boolean) to service_role;
