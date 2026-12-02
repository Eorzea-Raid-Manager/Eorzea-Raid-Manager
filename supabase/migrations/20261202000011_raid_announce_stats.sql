-- Phase 3-A: 레이드 진행·트라이 기록, 공지, 통계
-- 쓰기는 모두 RPC로만 처리합니다. (RAID_EDIT / ANNOUNCE 권한)

create type public.raid_status as enum ('NOT_STARTED', 'PROGRESS', 'CLEAR');
create type public.attempt_result as enum ('WIPE', 'CLEAR');

create table public.raid_progress (
  id               uuid primary key default gen_random_uuid(),
  party_id         uuid not null references public.parties(id) on delete cascade,
  content_type     public.party_type not null default 'OTHER',
  raid_name        text not null check (char_length(raid_name) between 1 and 60),
  floor            smallint check (floor between 1 and 20),
  current_progress text check (char_length(current_progress) <= 60),
  target_progress  text check (char_length(target_progress) <= 60),
  status           public.raid_status not null default 'NOT_STARTED',
  cleared_at       timestamptz,
  video_url        text check (char_length(video_url) <= 500 and video_url ~* '^https?://'),
  material_url     text check (char_length(material_url) <= 500 and material_url ~* '^https?://'),
  created_by       uuid references public.profiles(id) on delete set null,
  updated_by       uuid references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index raid_progress_uq on public.raid_progress (party_id, raid_name, coalesce(floor, 0));
create trigger raid_progress_updated before update on public.raid_progress
  for each row execute function private.set_updated_at();

create table public.raid_attempts (
  id               uuid primary key default gen_random_uuid(),
  party_id         uuid not null references public.parties(id) on delete cascade,
  raid_progress_id uuid not null references public.raid_progress(id) on delete cascade,
  schedule_id      uuid references public.schedules(id) on delete set null,
  attempt_no       integer not null,
  result           public.attempt_result not null,
  progress_note    text check (char_length(progress_note) <= 200),
  attempted_at     timestamptz not null default now(),
  created_by       uuid references public.profiles(id) on delete set null,
  unique (raid_progress_id, attempt_no)
);
create index raid_attempts_party_idx on public.raid_attempts (party_id, attempted_at desc);

create table public.announcements (
  id         uuid primary key default gen_random_uuid(),
  party_id   uuid not null references public.parties(id) on delete cascade,
  title      text not null check (char_length(title) between 1 and 80),
  body       text not null check (char_length(body) between 1 and 5000),
  is_pinned  boolean not null default false,
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index announcements_party_idx on public.announcements (party_id, is_pinned desc, created_at desc);
create trigger announcements_updated before update on public.announcements
  for each row execute function private.set_updated_at();

alter table public.raid_progress  enable row level security;
alter table public.raid_attempts  enable row level security;
alter table public.announcements  enable row level security;
grant select on public.raid_progress, public.raid_attempts, public.announcements to authenticated;
create policy raid_progress_select on public.raid_progress for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy raid_attempts_select on public.raid_attempts for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy announcements_select on public.announcements for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());

-- ── 레이드 진행 ───────────────────────────────────────────────────────
-- p_id가 null이면 새로 만들고, 있으면 수정합니다. 상태를 CLEAR로 바꾸면 클리어 시각이 기록됩니다.
create function public.save_raid_progress(
  p_party uuid, p_id uuid, p_content_type public.party_type, p_raid_name text, p_floor smallint,
  p_current text, p_target text, p_status public.raid_status, p_video text default null, p_material text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_old public.raid_progress;
  v_cleared timestamptz;
begin
  perform private.assert_can(p_party, 'RAID_EDIT');
  if p_id is not null then
    select * into v_old from public.raid_progress where id = p_id and party_id = p_party;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  end if;
  v_cleared := case
    when p_status <> 'CLEAR' then null
    else coalesce(v_old.cleared_at, now()) end;

  if p_id is null then
    insert into public.raid_progress (party_id, content_type, raid_name, floor, current_progress, target_progress,
                                      status, cleared_at, video_url, material_url, created_by, updated_by)
    values (p_party, p_content_type, btrim(p_raid_name), p_floor, nullif(btrim(p_current), ''), nullif(btrim(p_target), ''),
            p_status, v_cleared, nullif(btrim(p_video), ''), nullif(btrim(p_material), ''), auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.raid_progress
       set content_type = p_content_type, raid_name = btrim(p_raid_name), floor = p_floor,
           current_progress = nullif(btrim(p_current), ''), target_progress = nullif(btrim(p_target), ''),
           status = p_status, cleared_at = v_cleared, video_url = nullif(btrim(p_video), ''),
           material_url = nullif(btrim(p_material), ''), updated_by = auth.uid()
     where id = p_id;
  end if;
  return v_id;
end $$;

create function public.delete_raid_progress(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r public.raid_progress;
begin
  select * into r from public.raid_progress where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(r.party_id, 'RAID_EDIT');
  delete from public.raid_progress where id = p_id;
  perform private.write_audit(r.party_id, 'raid.delete', 'raid_progress', p_id::text,
                              jsonb_build_object('raid_name', r.raid_name, 'floor', r.floor), null);
end $$;

-- 트라이 기록. 번호는 서버가 매기고, 클리어 기록은 진행 상태도 함께 바꿉니다.
create function public.record_attempt(
  p_progress uuid, p_result public.attempt_result, p_note text default null,
  p_schedule uuid default null, p_attempted_at timestamptz default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  r public.raid_progress;
  v_no integer;
  v_id uuid;
  v_at timestamptz := coalesce(p_attempted_at, now());
begin
  select * into r from public.raid_progress where id = p_progress;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(r.party_id, 'RAID_EDIT');
  if p_schedule is not null and not exists (
       select 1 from public.schedules where id = p_schedule and party_id = r.party_id) then
    raise exception 'not found' using errcode = 'P0002';
  end if;

  select coalesce(max(attempt_no), 0) + 1 into v_no from public.raid_attempts where raid_progress_id = p_progress;
  insert into public.raid_attempts (party_id, raid_progress_id, schedule_id, attempt_no, result, progress_note,
                                    attempted_at, created_by)
  values (r.party_id, p_progress, p_schedule, v_no, p_result, nullif(btrim(p_note), ''), v_at, auth.uid())
  returning id into v_id;

  if p_result = 'CLEAR' and r.status <> 'CLEAR' then
    update public.raid_progress set status = 'CLEAR', cleared_at = v_at, updated_by = auth.uid() where id = p_progress;
  elsif r.status = 'NOT_STARTED' then
    update public.raid_progress set status = 'PROGRESS', updated_by = auth.uid() where id = p_progress;
  end if;
  return v_id;
end $$;

create function public.delete_attempt(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.raid_attempts;
begin
  select * into a from public.raid_attempts where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(a.party_id, 'RAID_EDIT');
  delete from public.raid_attempts where id = p_id;
end $$;

-- ── 공지 ──────────────────────────────────────────────────────────────
create function public.save_announcement(
  p_party uuid, p_id uuid, p_title text, p_body text, p_pinned boolean default false
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid := p_id;
begin
  perform private.assert_can(p_party, 'ANNOUNCE');
  if p_pinned and (select count(*) from public.announcements
                    where party_id = p_party and is_pinned and id is distinct from p_id) >= 3 then
    raise exception 'pin limit reached' using errcode = 'P0001';
  end if;
  if p_id is null then
    insert into public.announcements (party_id, title, body, is_pinned, created_by)
    values (p_party, btrim(p_title), btrim(p_body), p_pinned, auth.uid())
    returning id into v_id;
  else
    update public.announcements set title = btrim(p_title), body = btrim(p_body), is_pinned = p_pinned
     where id = p_id and party_id = p_party;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create function public.set_announcement_pinned(p_id uuid, p_pinned boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.announcements;
begin
  select * into a from public.announcements where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(a.party_id, 'ANNOUNCE');
  if p_pinned and not a.is_pinned and (select count(*) from public.announcements
                                        where party_id = a.party_id and is_pinned) >= 3 then
    raise exception 'pin limit reached' using errcode = 'P0001';
  end if;
  update public.announcements set is_pinned = p_pinned where id = p_id;
end $$;

create function public.delete_announcement(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.announcements;
begin
  select * into a from public.announcements where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(a.party_id, 'ANNOUNCE');
  delete from public.announcements where id = p_id;
end $$;

-- ── 통계 ──────────────────────────────────────────────────────────────
-- 참석률 = (참석 + 부분 참석) ÷ 대상 일정 수. 미응답은 대상에 포함하고, 취소된 일정과 아직 끝나지 않은 일정,
-- 공대원이 가입하기 전에 시작한 일정은 제외합니다. 공대 평균은 전체 합산(참석한 횟수 ÷ 대상 횟수)입니다.
create function public.party_stats(p_party uuid, p_from timestamptz, p_to timestamptz) returns jsonb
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
  monthly as (
    select to_char(start_at at time zone 'Asia/Seoul', 'YYYY-MM') as month,
           count(distinct sid) as schedules,
           count(*) filter (where status in ('AVAILABLE', 'PARTIAL')) as attended,
           count(*) as expected
      from att group by 1)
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
    'attended', (select coalesce(sum(available + partial), 0) from per_member),
    'expected', (select coalesce(sum(total), 0) from per_member),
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

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
