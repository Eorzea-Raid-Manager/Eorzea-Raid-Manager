-- Phase 2: 로스터(8인 편성), 대타, 편성 템플릿, 일정 복사
-- 쓰기는 모두 RPC로만 처리합니다.

create table public.roster_positions (
  code       text primary key,
  kind       text not null check (kind in ('TANK', 'HEALER', 'DPS')),
  label_ko   text not null,
  sort_order smallint not null
);
insert into public.roster_positions (code, kind, label_ko, sort_order) values
  ('MT', 'TANK',   '메인 탱커', 1),
  ('ST', 'TANK',   '서브 탱커', 2),
  ('H1', 'HEALER', '힐러 1',    3),
  ('H2', 'HEALER', '힐러 2',    4),
  ('D1', 'DPS',    '딜러 1',    5),
  ('D2', 'DPS',    '딜러 2',    6),
  ('D3', 'DPS',    '딜러 3',    7),
  ('D4', 'DPS',    '딜러 4',    8);

create table public.roster_assignments (
  schedule_id     uuid not null references public.schedules(id) on delete cascade,
  position_code   text not null references public.roster_positions(code),
  party_id        uuid not null references public.parties(id) on delete cascade,
  member_user_id  uuid references public.profiles(id) on delete set null,
  job_code        text references public.jobs(code),
  is_substitute   boolean not null default false,
  substitute_name text check (char_length(substitute_name) between 1 and 30),
  updated_by      uuid references public.profiles(id) on delete set null,
  updated_at      timestamptz not null default now(),
  primary key (schedule_id, position_code),
  -- 공대원이 아닌 외부 대타는 이름으로만 기록합니다.
  check (substitute_name is null or (member_user_id is null and is_substitute))
);
-- 한 일정에서 한 사람은 한 자리에만
create unique index roster_assignments_member_uq
  on public.roster_assignments (schedule_id, member_user_id) where member_user_id is not null;
create index roster_assignments_party_idx on public.roster_assignments (party_id);

create table public.party_templates (
  id              uuid primary key default gen_random_uuid(),
  party_id        uuid not null references public.parties(id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 30),
  roster_snapshot jsonb not null default '[]'::jsonb,
  created_by      uuid references public.profiles(id) on delete set null,
  created_at      timestamptz not null default now(),
  unique (party_id, name)
);

alter table public.roster_positions   enable row level security;
alter table public.roster_assignments enable row level security;
alter table public.party_templates    enable row level security;

grant select on public.roster_positions, public.roster_assignments, public.party_templates to authenticated;
create policy roster_positions_read on public.roster_positions for select to authenticated using (true);
create policy roster_assignments_select on public.roster_assignments for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy party_templates_select on public.party_templates for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());

-- 로스터 JSON 검증 후 한 일정의 로스터를 통째로 교체합니다.
-- 항목: {position_code, member_user_id?, job_code?, is_substitute?, substitute_name?}
create function private.replace_roster(p_schedule uuid, p_party uuid, p_items jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_item jsonb;
  v_pos text;
  v_member uuid;
  v_job text;
  v_sub boolean;
  v_name text;
  v_seen_pos text[] := '{}';
  v_seen_member uuid[] := '{}';
begin
  if jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 8 then
    raise exception 'invalid roster' using errcode = '22023';
  end if;

  delete from public.roster_assignments where schedule_id = p_schedule;

  for v_item in select * from jsonb_array_elements(p_items) loop
    v_pos := v_item ->> 'position_code';
    v_member := nullif(v_item ->> 'member_user_id', '')::uuid;
    v_job := nullif(v_item ->> 'job_code', '');
    v_sub := coalesce((v_item ->> 'is_substitute')::boolean, false);
    v_name := nullif(btrim(v_item ->> 'substitute_name'), '');

    if v_pos is null or not exists (select 1 from public.roster_positions where code = v_pos) then
      raise exception 'invalid position' using errcode = '22023';
    end if;
    if v_pos = any (v_seen_pos) then raise exception 'duplicate position' using errcode = '22023'; end if;
    v_seen_pos := v_seen_pos || v_pos;

    if v_member is not null then
      if v_member = any (v_seen_member) then raise exception 'duplicate member' using errcode = '22023'; end if;
      v_seen_member := v_seen_member || v_member;
      if not exists (select 1 from public.party_members where party_id = p_party and user_id = v_member) then
        raise exception 'not a member' using errcode = '22023';
      end if;
    end if;
    if v_job is not null and not exists (select 1 from public.jobs where code = v_job) then
      raise exception 'invalid job' using errcode = '22023';
    end if;
    if v_name is not null then
      v_member := null; v_sub := true;
    end if;
    -- 빈 자리(멤버도 대타 이름도 직업도 없음)는 저장하지 않습니다.
    continue when v_member is null and v_name is null and v_job is null;

    insert into public.roster_assignments (schedule_id, position_code, party_id, member_user_id, job_code,
                                           is_substitute, substitute_name, updated_by)
    values (p_schedule, v_pos, p_party, v_member, v_job, v_sub, v_name, auth.uid());
  end loop;
  return (select count(*) from public.roster_assignments where schedule_id = p_schedule);
end $$;

create function public.save_roster(p_schedule uuid, p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.schedules; v_n integer;
begin
  select * into s from public.schedules where id = p_schedule;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(s.party_id, 'ROSTER_EDIT');
  v_n := private.replace_roster(p_schedule, s.party_id, p_items);
  perform private.log_schedule(p_schedule, s.party_id, 'roster.save', jsonb_build_object('count', v_n));
end $$;

-- 다른 일정의 로스터를 복사 (예: 지난주 로스터). 같은 공대의 일정끼리만 가능합니다.
create function public.copy_roster(p_from uuid, p_to uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.schedules; b public.schedules; v_items jsonb;
begin
  select * into a from public.schedules where id = p_from;
  select * into b from public.schedules where id = p_to;
  if a.id is null or b.id is null or a.party_id <> b.party_id then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  perform private.assert_can(b.party_id, 'ROSTER_EDIT');
  select coalesce(jsonb_agg(jsonb_build_object(
           'position_code', r.position_code,
           'member_user_id', case when m.user_id is null then null else r.member_user_id end,
           'job_code', r.job_code, 'is_substitute', r.is_substitute,
           'substitute_name', r.substitute_name)), '[]'::jsonb)
    into v_items
    from public.roster_assignments r
    left join public.party_members m on m.party_id = r.party_id and m.user_id = r.member_user_id
   where r.schedule_id = p_from;
  perform private.replace_roster(p_to, b.party_id, v_items);
  perform private.log_schedule(p_to, b.party_id, 'roster.copy', jsonb_build_object('from', p_from));
end $$;

-- 편성 템플릿 저장 (일정의 현재 로스터를 스냅샷으로). 공대당 20개까지.
create function public.save_template(p_party uuid, p_name text, p_schedule uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_snap jsonb; v_name text := btrim(p_name);
begin
  perform private.assert_can(p_party, 'ROSTER_EDIT');
  if not exists (select 1 from public.schedules where id = p_schedule and party_id = p_party) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if (select count(*) from public.party_templates where party_id = p_party) >= 20 then
    raise exception 'template limit reached' using errcode = 'P0001';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'position_code', position_code, 'member_user_id', member_user_id, 'job_code', job_code,
           'is_substitute', is_substitute, 'substitute_name', substitute_name) order by position_code), '[]'::jsonb)
    into v_snap from public.roster_assignments where schedule_id = p_schedule;
  insert into public.party_templates (party_id, name, roster_snapshot, created_by)
  values (p_party, v_name, v_snap, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- 템플릿 적용: 탈퇴한 공대원은 자리에서 제외하고 직업만 남깁니다.
create function public.apply_template(p_template uuid, p_schedule uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.party_templates; s public.schedules; v_items jsonb;
begin
  select * into t from public.party_templates where id = p_template;
  select * into s from public.schedules where id = p_schedule;
  if t.id is null or s.id is null or t.party_id <> s.party_id then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  perform private.assert_can(s.party_id, 'ROSTER_EDIT');
  select coalesce(jsonb_agg(jsonb_build_object(
           'position_code', e ->> 'position_code',
           'member_user_id', case when m.user_id is null then null else e ->> 'member_user_id' end,
           'job_code', e ->> 'job_code',
           'is_substitute', coalesce((e ->> 'is_substitute')::boolean, false),
           'substitute_name', e ->> 'substitute_name')), '[]'::jsonb)
    into v_items
    from jsonb_array_elements(t.roster_snapshot) e
    left join public.party_members m
      on m.party_id = t.party_id and m.user_id = nullif(e ->> 'member_user_id', '')::uuid;
  perform private.replace_roster(p_schedule, s.party_id, v_items);
  perform private.log_schedule(p_schedule, s.party_id, 'roster.template', jsonb_build_object('template', t.name));
end $$;

create function public.delete_template(p_template uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare t public.party_templates;
begin
  select * into t from public.party_templates where id = p_template;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(t.party_id, 'ROSTER_EDIT');
  delete from public.party_templates where id = p_template;
end $$;

-- 일정 복사: 새 시작 시각으로 같은 내용의 일정을 만듭니다. (반복 없이 단건, 로스터 복사는 선택)
create function public.copy_schedule(p_schedule uuid, p_new_start timestamptz, p_copy_roster boolean default false)
returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.schedules; v_id uuid;
begin
  select * into s from public.schedules where id = p_schedule;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(s.party_id, 'SCHEDULE_EDIT');
  insert into public.schedules (party_id, title, content_type, start_at, end_at, goal, description,
                                reference_url, attendance_deadline, created_by, updated_by)
  values (s.party_id, s.title, s.content_type, p_new_start, p_new_start + (s.end_at - s.start_at),
          s.goal, s.description, s.reference_url,
          case when s.attendance_deadline is null then null
               else p_new_start - (s.start_at - s.attendance_deadline) end,
          auth.uid(), auth.uid())
  returning id into v_id;
  perform private.log_schedule(v_id, s.party_id, 'create', jsonb_build_object('copied_from', p_schedule));
  if p_copy_roster then
    perform public.copy_roster(p_schedule, v_id);
  end if;
  return v_id;
end $$;

revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
revoke execute on function private.replace_roster(uuid, uuid, jsonb) from public, anon, authenticated;
