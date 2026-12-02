-- Phase 2: 일정, 반복 일정, 참석, 변경 이력
-- 클라이언트는 이 테이블들에 직접 쓰지 못하고, 모든 변경은 RPC(security definer)로만 처리합니다.
-- 시간은 timestamptz로 저장하고, 반복 규칙의 요일·시각은 한국 시간(Asia/Seoul) 기준으로 계산합니다.

create type public.recurrence_rule as enum ('WEEKLY', 'BIWEEKLY');
create type public.attendance_status as enum ('AVAILABLE', 'PARTIAL', 'UNAVAILABLE', 'PENDING');

-- 반복 규칙 (원본). 개별 일정은 schedules에 행으로 만들어 두고, 한 회차만 고치면 그 행만 바뀝니다.
create table public.schedule_recurrences (
  id                    uuid primary key default gen_random_uuid(),
  party_id              uuid not null references public.parties(id) on delete cascade,
  rule                  public.recurrence_rule not null,
  weekdays              smallint[] not null,          -- ISO 요일: 1(월) ~ 7(일)
  first_start_at        timestamptz not null,
  duration_min          integer not null check (duration_min between 15 and 1440),
  until_date            date,
  generated_until       date not null,                -- 이 날짜까지 일정 행을 만들어 둠 (KST)
  title                 text not null check (char_length(title) between 1 and 60),
  content_type          public.party_type not null default 'OTHER',
  goal                  text check (char_length(goal) <= 200),
  description           text check (char_length(description) <= 2000),
  reference_url         text check (char_length(reference_url) <= 500 and reference_url ~* '^https?://'),
  deadline_hours_before smallint check (deadline_hours_before between 1 and 720),
  created_by            uuid references public.profiles(id) on delete set null,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now(),
  check (cardinality(weekdays) between 1 and 7),
  check (weekdays <@ array[1, 2, 3, 4, 5, 6, 7]::smallint[])
);
create index schedule_recurrences_party_idx on public.schedule_recurrences (party_id);
create trigger schedule_recurrences_updated before update on public.schedule_recurrences
  for each row execute function private.set_updated_at();

create table public.schedules (
  id                   uuid primary key default gen_random_uuid(),
  party_id             uuid not null references public.parties(id) on delete cascade,
  recurrence_id        uuid references public.schedule_recurrences(id) on delete set null,
  original_start_at    timestamptz,                   -- 반복에서 만들어진 원래 시작 시각
  title                text not null check (char_length(title) between 1 and 60),
  content_type         public.party_type not null default 'OTHER',
  start_at             timestamptz not null,
  end_at               timestamptz not null,
  goal                 text check (char_length(goal) <= 200),
  description          text check (char_length(description) <= 2000),
  reference_url        text check (char_length(reference_url) <= 500 and reference_url ~* '^https?://'),
  attendance_deadline  timestamptz,
  is_cancelled         boolean not null default false,
  cancel_reason        text check (char_length(cancel_reason) <= 200),
  created_by           uuid references public.profiles(id) on delete set null,
  updated_by           uuid references public.profiles(id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  check (end_at > start_at and end_at <= start_at + interval '24 hours')
);
create index schedules_party_start_idx on public.schedules (party_id, start_at);
create unique index schedules_series_occurrence_uq
  on public.schedules (recurrence_id, original_start_at) where recurrence_id is not null;
create trigger schedules_updated before update on public.schedules
  for each row execute function private.set_updated_at();

-- 참석 응답. 행이 없으면 "미응답(PENDING)"으로 봅니다.
create table public.schedule_attendance (
  schedule_id         uuid not null references public.schedules(id) on delete cascade,
  user_id             uuid not null references public.profiles(id) on delete cascade,
  party_id            uuid not null references public.parties(id) on delete cascade,
  status              public.attendance_status not null default 'PENDING',
  expected_arrival_at timestamptz,
  expected_leave_at   timestamptz,
  reason              text check (char_length(reason) <= 200),
  responded_at        timestamptz,
  updated_at          timestamptz not null default now(),
  primary key (schedule_id, user_id)
);
create index schedule_attendance_party_user_idx on public.schedule_attendance (party_id, user_id);

create table public.schedule_attendance_history (
  id          uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  party_id    uuid not null references public.parties(id) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  from_status public.attendance_status not null,
  to_status   public.attendance_status not null,
  changed_by  uuid references public.profiles(id) on delete set null,
  changed_at  timestamptz not null default now()
);
create index schedule_attendance_history_idx on public.schedule_attendance_history (schedule_id, changed_at);

-- 일정 변경 이력 (공대원 모두 열람). 일정이 삭제되면 audit_logs에만 남습니다.
create table public.schedule_history (
  id          uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  party_id    uuid not null references public.parties(id) on delete cascade,
  actor_id    uuid references public.profiles(id) on delete set null,
  action      text not null,
  detail      jsonb,
  created_at  timestamptz not null default now()
);
create index schedule_history_idx on public.schedule_history (schedule_id, created_at desc);

-- ── RLS: 같은 공대원만 조회, 쓰기는 RPC만 ─────────────────────────────
alter table public.schedule_recurrences        enable row level security;
alter table public.schedules                   enable row level security;
alter table public.schedule_attendance         enable row level security;
alter table public.schedule_attendance_history enable row level security;
alter table public.schedule_history            enable row level security;

grant select on public.schedule_recurrences, public.schedules, public.schedule_attendance,
                public.schedule_attendance_history, public.schedule_history to authenticated;

create policy schedule_recurrences_select on public.schedule_recurrences for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy schedules_select on public.schedules for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy schedule_attendance_select on public.schedule_attendance for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy schedule_attendance_history_select on public.schedule_attendance_history for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy schedule_history_select on public.schedule_history for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());

-- ── 내부 헬퍼 ──────────────────────────────────────────────────────────
-- 권한 + 보관 여부 확인
create function private.assert_can(p_party uuid, p_feature text) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if not private.has_party_permission(p_party, p_feature) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if exists (select 1 from public.parties where id = p_party and archived_at is not null) then
    raise exception 'party archived' using errcode = 'P0001';
  end if;
end $$;

create function private.log_schedule(p_schedule uuid, p_party uuid, p_action text, p_detail jsonb)
returns void language sql security definer set search_path = '' as $$
  insert into public.schedule_history (schedule_id, party_id, actor_id, action, detail)
  values (p_schedule, p_party, auth.uid(), p_action, p_detail)
$$;

-- 반복 일정 행 만들기: [p_from, p_to] (KST 날짜) 범위. 이미 있는 회차는 건너뜁니다.
create function private.generate_occurrences(p_rec_id uuid, p_from date, p_to date) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r public.schedule_recurrences;
  v_first timestamp;
  v_week0 date;
  v_n integer;
  v_total integer;
begin
  select * into r from public.schedule_recurrences where id = p_rec_id;
  v_first := r.first_start_at at time zone 'Asia/Seoul';
  v_week0 := date_trunc('week', v_first)::date;

  insert into public.schedules (party_id, recurrence_id, original_start_at, title, content_type,
                                start_at, end_at, goal, description, reference_url,
                                attendance_deadline, created_by, updated_by)
  select r.party_id, r.id, s.st, r.title, r.content_type,
         s.st, s.st + make_interval(mins => r.duration_min), r.goal, r.description, r.reference_url,
         case when r.deadline_hours_before is null then null
              else s.st - make_interval(hours => r.deadline_hours_before) end,
         r.created_by, r.created_by
  from (
    select ((g.d::date + v_first::time) at time zone 'Asia/Seoul') as st, g.d::date as dd
    from generate_series(greatest(p_from, v_first::date)::timestamp, p_to::timestamp, interval '1 day') as g(d)
  ) s
  where extract(isodow from s.dd)::smallint = any (r.weekdays)
    and (r.rule = 'WEEKLY' or ((s.dd - v_week0) / 7) % 2 = 0)
    and (r.until_date is null or s.dd <= r.until_date)
  on conflict (recurrence_id, original_start_at) where recurrence_id is not null do nothing;
  get diagnostics v_n = row_count;

  select count(*) into v_total from public.schedules where recurrence_id = p_rec_id;
  if v_total > 200 then
    raise exception 'too many occurrences' using errcode = 'P0001';
  end if;

  update public.schedule_recurrences set generated_until = greatest(generated_until, p_to) where id = p_rec_id;
  return v_n;
end $$;

-- ── 일정 RPC ───────────────────────────────────────────────────────────
-- 일정 등록. 반복 규칙을 주면 12주 치(또는 종료일까지) 일정을 함께 만듭니다.
create function public.create_schedule(
  p_party uuid,
  p_title text,
  p_content_type public.party_type,
  p_start timestamptz,
  p_end timestamptz,
  p_goal text default null,
  p_description text default null,
  p_reference_url text default null,
  p_deadline timestamptz default null,
  p_repeat_rule public.recurrence_rule default null,
  p_repeat_weekdays smallint[] default null,
  p_repeat_until date default null,
  p_deadline_hours_before smallint default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_rec uuid;
  v_title text := btrim(p_title);
  v_start_date date := (p_start at time zone 'Asia/Seoul')::date;
  v_weekdays smallint[];
  v_to date;
begin
  perform private.assert_can(p_party, 'SCHEDULE_EDIT');
  if p_end <= p_start or p_end > p_start + interval '24 hours' then
    raise exception 'invalid time range' using errcode = '22023';
  end if;
  if p_deadline is not null and p_deadline > p_start then
    raise exception 'deadline must be before start' using errcode = '22023';
  end if;

  if p_repeat_rule is null then
    insert into public.schedules (party_id, title, content_type, start_at, end_at, goal, description,
                                  reference_url, attendance_deadline, created_by, updated_by)
    values (p_party, v_title, p_content_type, p_start, p_end, nullif(btrim(p_goal), ''),
            nullif(btrim(p_description), ''), nullif(btrim(p_reference_url), ''), p_deadline,
            auth.uid(), auth.uid())
    returning id into v_id;
    perform private.log_schedule(v_id, p_party, 'create', jsonb_build_object('title', v_title, 'start_at', p_start));
    return v_id;
  end if;

  v_weekdays := coalesce(p_repeat_weekdays,
                         array[extract(isodow from (p_start at time zone 'Asia/Seoul'))::smallint]);
  if p_repeat_until is not null and (p_repeat_until < v_start_date or p_repeat_until > v_start_date + 180) then
    raise exception 'invalid repeat end date' using errcode = '22023';
  end if;
  v_to := least(coalesce(p_repeat_until, v_start_date + 83), v_start_date + 180);

  insert into public.schedule_recurrences (party_id, rule, weekdays, first_start_at, duration_min, until_date,
                                           generated_until, title, content_type, goal, description,
                                           reference_url, deadline_hours_before, created_by)
  values (p_party, p_repeat_rule, v_weekdays, p_start, (extract(epoch from (p_end - p_start)) / 60)::integer,
          p_repeat_until, v_start_date - 1, v_title, p_content_type, nullif(btrim(p_goal), ''),
          nullif(btrim(p_description), ''), nullif(btrim(p_reference_url), ''),
          p_deadline_hours_before, auth.uid())
  returning id into v_rec;

  perform private.generate_occurrences(v_rec, v_start_date, v_to);

  select id into v_id from public.schedules where recurrence_id = v_rec order by start_at limit 1;
  if v_id is null then
    raise exception 'no occurrences generated' using errcode = '22023';
  end if;
  insert into public.schedule_history (schedule_id, party_id, actor_id, action, detail)
  select id, party_id, auth.uid(), 'create',
         jsonb_build_object('title', v_title, 'recurrence_id', v_rec)
  from public.schedules where recurrence_id = v_rec;
  perform private.write_audit(p_party, 'schedule.create_series', 'schedule_recurrence', v_rec::text, null,
                              jsonb_build_object('title', v_title, 'rule', p_repeat_rule));
  return v_id;
end $$;

-- 일정 수정. 반복 일정은 이번 회차만(THIS) 또는 이후 전체(FOLLOWING, 날짜는 유지하고 시각·내용만 변경)
create function public.update_schedule(
  p_schedule uuid,
  p_title text,
  p_content_type public.party_type,
  p_start timestamptz,
  p_end timestamptz,
  p_goal text default null,
  p_description text default null,
  p_reference_url text default null,
  p_deadline timestamptz default null,
  p_scope text default 'THIS'
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.schedules;
  v_title text := btrim(p_title);
  v_goal text := nullif(btrim(p_goal), '');
  v_desc text := nullif(btrim(p_description), '');
  v_url text := nullif(btrim(p_reference_url), '');
  v_time time := (p_start at time zone 'Asia/Seoul')::time;
  v_hours smallint;
begin
  select * into s from public.schedules where id = p_schedule;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(s.party_id, 'SCHEDULE_EDIT');
  if p_scope not in ('THIS', 'FOLLOWING') then raise exception 'invalid scope' using errcode = '22023'; end if;
  if p_end <= p_start or p_end > p_start + interval '24 hours' then
    raise exception 'invalid time range' using errcode = '22023';
  end if;
  if p_deadline is not null and p_deadline > p_start then
    raise exception 'deadline must be before start' using errcode = '22023';
  end if;

  update public.schedules
     set title = v_title, content_type = p_content_type, start_at = p_start, end_at = p_end,
         goal = v_goal, description = v_desc, reference_url = v_url, attendance_deadline = p_deadline,
         updated_by = auth.uid()
   where id = p_schedule;
  perform private.log_schedule(p_schedule, s.party_id, 'update', jsonb_build_object(
    'scope', p_scope,
    'before', jsonb_build_object('title', s.title, 'start_at', s.start_at, 'end_at', s.end_at),
    'after',  jsonb_build_object('title', v_title, 'start_at', p_start, 'end_at', p_end)));

  if p_scope = 'FOLLOWING' and s.recurrence_id is not null then
    if p_deadline is not null then
      v_hours := least(720, greatest(1, round(extract(epoch from (p_start - p_deadline)) / 3600)))::smallint;
    end if;
    update public.schedule_recurrences
       set title = v_title, content_type = p_content_type, goal = v_goal, description = v_desc,
           reference_url = v_url, deadline_hours_before = v_hours,
           duration_min = (extract(epoch from (p_end - p_start)) / 60)::integer,
           first_start_at = (((first_start_at at time zone 'Asia/Seoul')::date + v_time) at time zone 'Asia/Seoul')
     where id = s.recurrence_id;

    update public.schedules t
       set title = v_title, content_type = p_content_type, goal = v_goal, description = v_desc,
           reference_url = v_url,
           start_at = (((t.start_at at time zone 'Asia/Seoul')::date + v_time) at time zone 'Asia/Seoul'),
           end_at = (((t.start_at at time zone 'Asia/Seoul')::date + v_time) at time zone 'Asia/Seoul')
                    + (p_end - p_start),
           attendance_deadline = case when v_hours is null then null
             else (((t.start_at at time zone 'Asia/Seoul')::date + v_time) at time zone 'Asia/Seoul')
                  - make_interval(hours => v_hours) end,
           updated_by = auth.uid()
     where t.recurrence_id = s.recurrence_id
       and t.id <> p_schedule
       and t.original_start_at > s.original_start_at;
    perform private.write_audit(s.party_id, 'schedule.update_following', 'schedule', p_schedule::text, null,
                                jsonb_build_object('title', v_title));
  end if;
end $$;

-- 일정 취소 / 취소 해제 (이번 회차만)
create function public.set_schedule_cancelled(p_schedule uuid, p_cancelled boolean, p_reason text default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare s public.schedules;
begin
  select * into s from public.schedules where id = p_schedule;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(s.party_id, 'SCHEDULE_EDIT');
  update public.schedules
     set is_cancelled = p_cancelled,
         cancel_reason = case when p_cancelled then nullif(btrim(p_reason), '') else null end,
         updated_by = auth.uid()
   where id = p_schedule;
  perform private.log_schedule(p_schedule, s.party_id, case when p_cancelled then 'cancel' else 'restore' end,
                               jsonb_build_object('reason', p_reason));
end $$;

-- 일정 삭제. FOLLOWING이면 이 회차를 포함해 이후 반복 일정을 모두 삭제하고 반복을 끝냅니다.
create function public.delete_schedule(p_schedule uuid, p_scope text default 'THIS') returns void
language plpgsql security definer set search_path = '' as $$
declare s public.schedules;
begin
  select * into s from public.schedules where id = p_schedule;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(s.party_id, 'SCHEDULE_EDIT');
  if p_scope not in ('THIS', 'FOLLOWING') then raise exception 'invalid scope' using errcode = '22023'; end if;

  if p_scope = 'FOLLOWING' and s.recurrence_id is not null then
    delete from public.schedules
     where recurrence_id = s.recurrence_id and original_start_at >= s.original_start_at;
    update public.schedule_recurrences
       set until_date = ((s.original_start_at at time zone 'Asia/Seoul')::date - 1)
     where id = s.recurrence_id;
    perform private.write_audit(s.party_id, 'schedule.delete_following', 'schedule', p_schedule::text,
                                jsonb_build_object('title', s.title, 'start_at', s.start_at), null);
  else
    delete from public.schedules where id = p_schedule;
    perform private.write_audit(s.party_id, 'schedule.delete', 'schedule', p_schedule::text,
                                jsonb_build_object('title', s.title, 'start_at', s.start_at), null);
  end if;
end $$;

-- 반복 일정을 12주 더 만들기 (종료일이 있으면 그 날짜까지)
create function public.extend_recurrence(p_recurrence uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  r public.schedule_recurrences;
  v_to date;
begin
  select * into r from public.schedule_recurrences where id = p_recurrence;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(r.party_id, 'SCHEDULE_EDIT');
  v_to := least(r.generated_until + 84, coalesce(r.until_date, r.generated_until + 84));
  if v_to <= r.generated_until then return 0; end if;
  return private.generate_occurrences(p_recurrence, r.generated_until + 1, v_to);
end $$;

-- ── 참석 RPC ───────────────────────────────────────────────────────────
-- 본인 참석 응답. 마감 후, 취소된 일정, 종료된 일정에는 응답할 수 없습니다.
create function public.respond_attendance(
  p_schedule uuid,
  p_status public.attendance_status,
  p_arrival timestamptz default null,
  p_leave timestamptz default null,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  s public.schedules;
  v_old public.attendance_status;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into s from public.schedules where id = p_schedule;
  if not found or not private.is_party_member(s.party_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if p_status = 'PENDING' then raise exception 'invalid status' using errcode = '22023'; end if;
  if s.is_cancelled then raise exception 'schedule cancelled' using errcode = 'P0001'; end if;
  if s.end_at < now() then raise exception 'schedule ended' using errcode = 'P0001'; end if;
  if s.attendance_deadline is not null and now() > s.attendance_deadline then
    raise exception 'attendance closed' using errcode = 'P0001';
  end if;
  if p_status <> 'PARTIAL' then
    p_arrival := null; p_leave := null;
  elsif p_arrival is not null and p_leave is not null and p_leave <= p_arrival then
    raise exception 'invalid partial time' using errcode = '22023';
  end if;

  select status into v_old from public.schedule_attendance where schedule_id = p_schedule and user_id = v_uid;
  insert into public.schedule_attendance (schedule_id, user_id, party_id, status, expected_arrival_at,
                                          expected_leave_at, reason, responded_at, updated_at)
  values (p_schedule, v_uid, s.party_id, p_status, p_arrival, p_leave, nullif(btrim(p_reason), ''), now(), now())
  on conflict (schedule_id, user_id) do update
    set status = excluded.status, expected_arrival_at = excluded.expected_arrival_at,
        expected_leave_at = excluded.expected_leave_at, reason = excluded.reason,
        responded_at = now(), updated_at = now();

  if coalesce(v_old, 'PENDING') <> p_status then
    insert into public.schedule_attendance_history (schedule_id, party_id, user_id, from_status, to_status, changed_by)
    values (p_schedule, s.party_id, v_uid, coalesce(v_old, 'PENDING'), p_status, v_uid);
  end if;
end $$;

-- 관리자가 공대원 참석 상태를 대신 지정 (마감 이후에도 가능, 미응답으로 되돌리기 포함)
create function public.set_member_attendance(
  p_schedule uuid,
  p_user uuid,
  p_status public.attendance_status,
  p_arrival timestamptz default null,
  p_leave timestamptz default null,
  p_reason text default null
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  s public.schedules;
  v_old public.attendance_status;
begin
  select * into s from public.schedules where id = p_schedule;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(s.party_id, 'ATTENDANCE_MANAGE');
  if not exists (select 1 from public.party_members where party_id = s.party_id and user_id = p_user) then
    raise exception 'not a member' using errcode = '22023';
  end if;
  if p_status <> 'PARTIAL' then
    p_arrival := null; p_leave := null;
  elsif p_arrival is not null and p_leave is not null and p_leave <= p_arrival then
    raise exception 'invalid partial time' using errcode = '22023';
  end if;

  select status into v_old from public.schedule_attendance where schedule_id = p_schedule and user_id = p_user;
  insert into public.schedule_attendance (schedule_id, user_id, party_id, status, expected_arrival_at,
                                          expected_leave_at, reason, responded_at, updated_at)
  values (p_schedule, p_user, s.party_id, p_status, p_arrival, p_leave, nullif(btrim(p_reason), ''),
          case when p_status = 'PENDING' then null else now() end, now())
  on conflict (schedule_id, user_id) do update
    set status = excluded.status, expected_arrival_at = excluded.expected_arrival_at,
        expected_leave_at = excluded.expected_leave_at, reason = excluded.reason,
        responded_at = excluded.responded_at, updated_at = now();

  if coalesce(v_old, 'PENDING') <> p_status then
    insert into public.schedule_attendance_history (schedule_id, party_id, user_id, from_status, to_status, changed_by)
    values (p_schedule, s.party_id, p_user, coalesce(v_old, 'PENDING'), p_status, auth.uid());
  end if;
end $$;

-- 참석 마감 / 마감 해제
create function public.close_attendance(p_schedule uuid, p_closed boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.schedules;
begin
  select * into s from public.schedules where id = p_schedule;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(s.party_id, 'ATTENDANCE_MANAGE');
  update public.schedules
     set attendance_deadline = case when p_closed then now() else null end, updated_by = auth.uid()
   where id = p_schedule;
  perform private.log_schedule(p_schedule, s.party_id, case when p_closed then 'attendance.close' else 'attendance.reopen' end, null);
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- private 함수는 RPC 안에서만 쓰고 클라이언트가 직접 호출하지 못하게 합니다.
revoke execute on function private.assert_can(uuid, text), private.log_schedule(uuid, uuid, text, jsonb),
  private.generate_occurrences(uuid, date, date) from public, anon, authenticated;
