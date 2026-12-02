-- 추가 알림(마감 임박·3시간 전 재알림), 초대 링크 미리보기, 캘린더 구독

-- ── 참석 응답 알림 ─────────────────────────────────────────────────────
alter table public.attendance_reminders drop constraint attendance_reminders_kind_check;
alter table public.attendance_reminders add constraint attendance_reminders_kind_check
  check (kind in ('UNRESPONDED', 'START_SOON', 'UNRESPONDED_FINAL', 'DEADLINE_SOON'));

create or replace function private.run_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  s record;
  v_names text;
  v_count integer := 0;
  v_n integer;
begin
  for s in
    select sc.* from public.schedules sc
     where not sc.is_cancelled and sc.start_at > now() and sc.start_at <= now() + interval '24 hours'
       and (sc.attendance_deadline is null or sc.attendance_deadline > now())
       and not exists (select 1 from public.attendance_reminders r where r.schedule_id = sc.id and r.kind = 'UNRESPONDED')
  loop
    insert into public.attendance_reminders (schedule_id, kind) values (s.id, 'UNRESPONDED');
    with pending as (
      select m.user_id, p.nickname from public.party_members m
        join public.profiles p on p.id = m.user_id
       where m.party_id = s.party_id and m.joined_at <= s.start_at
         and not exists (select 1 from public.schedule_attendance a
                          where a.schedule_id = s.id and a.user_id = m.user_id and a.status <> 'PENDING')),
    ins as (
      insert into public.notifications (user_id, party_id, kind, title, body, link)
      select user_id, s.party_id, 'ATTENDANCE_REMINDER', '참석 응답이 필요해요: ' || s.title,
             private.kst(s.start_at) || ' 시작', '/parties/' || s.party_id || '/schedules/' || s.id
        from pending returning 1)
    select string_agg(nickname, ', ' order by nickname) into v_names from pending;
    if v_names is not null then
      perform private.enqueue_discord(s.party_id, 'ATTENDANCE_REMINDER',
        '참석 응답이 필요해요: ' || s.title || ' (' || private.kst(s.start_at) || E')\n미응답: ' || v_names);
    end if;
    v_count := v_count + 1;
  end loop;

  for s in
    select sc.* from public.schedules sc
     where not sc.is_cancelled and sc.start_at > now() and sc.start_at <= now() + interval '1 hour'
       and not exists (select 1 from public.attendance_reminders r where r.schedule_id = sc.id and r.kind = 'START_SOON')
  loop
    insert into public.attendance_reminders (schedule_id, kind) values (s.id, 'START_SOON');
    insert into public.notifications (user_id, party_id, kind, title, body, link)
    select a.user_id, s.party_id, 'SCHEDULE_SOON', '곧 시작해요: ' || s.title, private.kst(s.start_at) || ' 시작',
           '/parties/' || s.party_id || '/schedules/' || s.id
      from public.schedule_attendance a
     where a.schedule_id = s.id and a.status in ('AVAILABLE', 'PARTIAL');
    perform private.enqueue_discord(s.party_id, 'SCHEDULE_SOON', '곧 시작해요: ' || s.title || ' (' || private.kst(s.start_at) || ')');
    v_count := v_count + 1;
  end loop;
  -- 시작 3시간 전에도 응답이 없는 공대원에게 한 번 더, 관리 권한자에게는 미응답 요약을 보냅니다.
  for s in
    select sc.* from public.schedules sc
     where not sc.is_cancelled and sc.start_at > now() and sc.start_at <= now() + interval '3 hours'
       and (sc.attendance_deadline is null or sc.attendance_deadline > now())
       and exists (select 1 from public.attendance_reminders r where r.schedule_id = sc.id and r.kind = 'UNRESPONDED' and r.created_at <= now() - interval '1 hour')
       and not exists (select 1 from public.attendance_reminders r where r.schedule_id = sc.id and r.kind = 'UNRESPONDED_FINAL')
  loop
    insert into public.attendance_reminders (schedule_id, kind) values (s.id, 'UNRESPONDED_FINAL');
    v_names := null; v_n := 0;
    select string_agg(p.nickname, ', ' order by p.nickname), count(*) into v_names, v_n
      from public.party_members m join public.profiles p on p.id = m.user_id
     where m.party_id = s.party_id and m.joined_at <= s.start_at
       and not exists (select 1 from public.schedule_attendance a
                        where a.schedule_id = s.id and a.user_id = m.user_id and a.status <> 'PENDING');
    if v_n > 0 then
      insert into public.notifications (user_id, party_id, kind, title, body, link)
      select m.user_id, s.party_id, 'ATTENDANCE_REMINDER', '곧 시작해요, 응답이 필요해요: ' || s.title,
             private.kst(s.start_at) || ' 시작 · 아직 응답하지 않았어요', '/parties/' || s.party_id || '/schedules/' || s.id
        from public.party_members m
       where m.party_id = s.party_id and m.joined_at <= s.start_at
         and not exists (select 1 from public.schedule_attendance a
                          where a.schedule_id = s.id and a.user_id = m.user_id and a.status <> 'PENDING');
      perform private.notify_managers(s.party_id, null, 'ATTENDANCE_REMINDER', '미응답 ' || v_n || '명: ' || s.title,
        v_names, '/parties/' || s.party_id || '/schedules/' || s.id);
      perform private.enqueue_discord(s.party_id, 'ATTENDANCE_REMINDER',
        '시작 3시간 전인데 아직 응답이 없어요: ' || s.title || ' (' || private.kst(s.start_at) || E')\n미응답: ' || v_names);
    end if;
    v_count := v_count + 1;
  end loop;

  -- 응답 마감 6시간 전
  for s in
    select sc.* from public.schedules sc
     where not sc.is_cancelled and sc.start_at > now()
       and sc.attendance_deadline > now() and sc.attendance_deadline <= now() + interval '6 hours'
       and not exists (select 1 from public.attendance_reminders r where r.schedule_id = sc.id and r.kind = 'DEADLINE_SOON')
  loop
    insert into public.attendance_reminders (schedule_id, kind) values (s.id, 'DEADLINE_SOON');
    insert into public.notifications (user_id, party_id, kind, title, body, link)
    select m.user_id, s.party_id, 'ATTENDANCE_REMINDER', '응답 마감이 다가와요: ' || s.title,
           private.kst(s.attendance_deadline) || '까지 응답해 주세요', '/parties/' || s.party_id || '/schedules/' || s.id
      from public.party_members m
     where m.party_id = s.party_id and m.joined_at <= s.start_at
       and not exists (select 1 from public.schedule_attendance a
                        where a.schedule_id = s.id and a.user_id = m.user_id and a.status <> 'PENDING');
    v_count := v_count + 1;
  end loop;
  return v_count;
end $$;

-- ── 초대 링크 미리보기 (디스코드·카카오톡 등이 링크를 열 때) ─────────────
-- 로그인 없이 호출되므로 유효한 링크일 때만 공대 이름·유형·인원을 돌려주고, 소개글과 디스코드 주소는 주지 않습니다.
create function public.invite_og(p_token text)
returns table (name text, type public.party_type, member_count integer, max_members smallint)
language sql stable security definer set search_path = '' as $$
  select p.name, p.type, (select count(*)::integer from public.party_members pm where pm.party_id = p.id), p.max_members
    from public.party_invites i join public.parties p on p.id = i.party_id
   where i.token = p_token and i.revoked_at is null and i.expires_at > now()
     and (i.max_uses is null or i.used_count < i.max_uses)
     and p.archived_at is null and p.recruit_status = 'OPEN'
$$;

-- ── 캘린더 구독 (구글·애플 캘린더에 주소 한 번 등록) ─────────────────────
-- 주소의 토큰이 곧 열쇠입니다. 유출되면 새로 발급해 이전 주소를 무효화할 수 있습니다.
create table public.calendar_tokens (
  user_id    uuid primary key references public.profiles(id) on delete cascade,
  token      text not null unique default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  created_at timestamptz not null default now()
);
alter table public.calendar_tokens enable row level security;  -- 정책·권한 없음: 함수로만 접근

create function public.my_calendar_token() returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into public.calendar_tokens (user_id) values (auth.uid()) on conflict (user_id) do nothing;
  select token into v_token from public.calendar_tokens where user_id = auth.uid();
  return v_token;
end $$;

create function public.rotate_calendar_token() returns text
language plpgsql security definer set search_path = '' as $$
declare v_token text;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  insert into public.calendar_tokens (user_id) values (auth.uid())
  on conflict (user_id) do update
    set token = replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''), created_at = now()
  returning token into v_token;
  return v_token;
end $$;

-- 로그인 없이 호출합니다. 토큰이 없으면 같은 오류를 돌려줍니다. 지난 14일~앞으로 120일 일정만 줍니다.
create function public.get_calendar_feed(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_user uuid;
begin
  select user_id into v_user from public.calendar_tokens where token = p_token;
  if not found then raise exception 'feed not found' using errcode = 'P0002'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', s.id, 'title', s.title, 'party', p.name, 'start_at', s.start_at, 'end_at', s.end_at,
             'cancelled', s.is_cancelled, 'goal', s.goal,
             'my_status', coalesce(a.status::text, 'PENDING'),
             'url_path', '/parties/' || s.party_id || '/schedules/' || s.id)
           order by s.start_at)
      from public.party_members m
      join public.parties p on p.id = m.party_id
      join public.schedules s on s.party_id = m.party_id
      left join public.schedule_attendance a on a.schedule_id = s.id and a.user_id = m.user_id
     where m.user_id = v_user and p.deletion_scheduled_at is null
       and s.start_at >= now() - interval '14 days' and s.start_at < now() + interval '120 days'), '[]'::jsonb);
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.run_retention() from authenticated;
