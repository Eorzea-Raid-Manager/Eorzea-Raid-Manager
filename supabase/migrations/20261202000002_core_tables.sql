-- Phase 1: 계정·공대·권한 테이블
create function private.set_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

-- ───────── 참조 데이터 ─────────
create table public.jobs (
  code        text primary key,
  name_ko     text not null,
  role        public.job_role not null,
  icon_url    text,
  sort_order  integer not null default 0,
  is_active   boolean not null default true,
  synced_at   timestamptz
);

create table public.time_slots (
  code        text primary key,
  label_ko    text not null,
  start_hour  smallint not null check (start_hour between 0 and 30),
  end_hour    smallint not null check (end_hour between 0 and 30),
  sort_order  integer not null default 0
);

-- ───────── 계정 ─────────
create table public.profiles (
  id              uuid primary key references auth.users (id) on delete cascade,
  nickname        text not null check (char_length(nickname) between 2 and 20),
  avatar_path     text,
  character_name  text check (character_name is null or char_length(character_name) <= 40),
  home_world      text check (home_world is null or char_length(home_world) <= 20),
  data_center     text check (data_center is null or char_length(data_center) <= 20),
  main_job        text references public.jobs (code) on update cascade on delete set null,
  intro           text check (intro is null or char_length(intro) <= 500),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger profiles_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();

-- 플랫폼 관리자는 별도 테이블로 둡니다. (profiles 컬럼으로 두면 본인 권한 상승 위험)
create table public.platform_admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  created_at  timestamptz not null default now()
);

-- 가입 시 프로필 자동 생성
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_nick text;
begin
  v_nick := left(coalesce(nullif(btrim(new.raw_user_meta_data ->> 'nickname'), ''),
                          split_part(coalesce(new.email, ''), '@', 1)), 20);
  if char_length(v_nick) < 2 then
    v_nick := 'user' || substr(new.id::text, 1, 4);
  end if;
  insert into public.profiles (id, nickname) values (new.id, v_nick);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ───────── 공대 ─────────
create table public.parties (
  id                    uuid primary key default gen_random_uuid(),
  name                  text not null check (char_length(name) between 2 and 40),
  intro                 text check (intro is null or char_length(intro) <= 1000),
  type                  public.party_type not null default 'OTHER',
  max_members           smallint not null default 8 check (max_members between 2 and 48),
  recruit_status        public.recruit_status not null default 'OPEN',
  is_public             boolean not null default false,
  discord_invite_url    text check (discord_invite_url is null or
                          discord_invite_url ~ '^https://(discord\.gg|discord\.com/invite)/[A-Za-z0-9-]{2,32}$'),
  recruiting_jobs       text[] not null default '{}',
  active_slots          text[] not null default '{}',
  regular_schedule_note text check (regular_schedule_note is null or char_length(regular_schedule_note) <= 200),
  created_by            uuid references public.profiles (id) on delete set null,
  archived_at           timestamptz,
  created_at            timestamptz not null default now(),
  updated_at            timestamptz not null default now()
);
create trigger parties_updated_at before update on public.parties
  for each row execute function private.set_updated_at();

-- 모집 직업·활동 시간대 코드가 참조 테이블에 있는지 검사
create function private.validate_party() returns trigger
language plpgsql set search_path = '' as $$
begin
  if exists (select 1 from unnest(new.recruiting_jobs) c
             where c not in (select code from public.jobs)) then
    raise exception 'invalid job code in recruiting_jobs' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(new.active_slots) c
             where c not in (select code from public.time_slots)) then
    raise exception 'invalid slot code in active_slots' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger parties_validate before insert or update on public.parties
  for each row execute function private.validate_party();

-- 사용자와 공대의 관계는 party_members로만 관리합니다.
create table public.party_members (
  id         uuid primary key default gen_random_uuid(),
  party_id   uuid not null references public.parties (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       public.party_role not null default 'MEMBER',
  main_job   text references public.jobs (code) on update cascade on delete set null,
  sub_job    text references public.jobs (code) on update cascade on delete set null,
  joined_at  timestamptz not null default now(),
  unique (party_id, user_id)
);
create index party_members_user_idx on public.party_members (user_id, party_id);
-- 공대장은 공대마다 정확히 1명
create unique index party_members_one_owner on public.party_members (party_id) where role = 'OWNER';

-- 정원 초과 방지 (동시 가입 경쟁 상태 방지를 위해 공대 행을 잠급니다)
create function private.enforce_capacity() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_max smallint;
  v_count integer;
begin
  select max_members into v_max from public.parties where id = new.party_id for update;
  select count(*) into v_count from public.party_members where party_id = new.party_id;
  if v_count >= v_max then
    raise exception 'party is full' using errcode = 'P0001';
  end if;
  return new;
end $$;
create trigger party_members_capacity before insert on public.party_members
  for each row execute function private.enforce_capacity();

-- 공대장 행은 직접 삭제할 수 없습니다. (위임 또는 공대 보관 후 처리)
create function private.guard_owner_delete() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.role = 'OWNER' and exists (select 1 from public.parties where id = old.party_id) then
    raise exception 'owner cannot be removed; transfer ownership first' using errcode = 'P0001';
  end if;
  return old;
end $$;
create trigger party_members_guard_owner before delete on public.party_members
  for each row execute function private.guard_owner_delete();

-- SUB_LEADER에게 허용할 기능 (공대장은 항상 전부 허용)
create table public.party_permissions (
  party_id     uuid not null references public.parties (id) on delete cascade,
  feature_key  text not null check (feature_key in (
                 'SCHEDULE_EDIT', 'ROSTER_EDIT', 'RAID_EDIT', 'ANNOUNCE',
                 'MEMBER_MANAGE', 'ATTENDANCE_MANAGE', 'DISCORD_NOTIFY')),
  granted      boolean not null default false,
  updated_by   uuid references public.profiles (id) on delete set null,
  updated_at   timestamptz not null default now(),
  primary key (party_id, feature_key)
);

-- 초대 링크 (토큰은 서버에서 무작위 생성)
create table public.party_invites (
  id          uuid primary key default gen_random_uuid(),
  party_id    uuid not null references public.parties (id) on delete cascade,
  token       text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_by  uuid references public.profiles (id) on delete set null,
  expires_at  timestamptz not null,
  max_uses    integer check (max_uses is null or max_uses > 0),
  used_count  integer not null default 0 check (used_count >= 0),
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index party_invites_party_idx on public.party_invites (party_id);

-- 가입 신청
create table public.party_join_requests (
  id          uuid primary key default gen_random_uuid(),
  party_id    uuid not null references public.parties (id) on delete cascade,
  user_id     uuid not null references public.profiles (id) on delete cascade,
  invite_id   uuid references public.party_invites (id) on delete set null,
  status      public.join_request_status not null default 'PENDING',
  message     text check (message is null or char_length(message) <= 200),
  decided_by  uuid references public.profiles (id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now()
);
create unique index party_join_requests_one_pending
  on public.party_join_requests (party_id, user_id) where status = 'PENDING';
create index party_join_requests_party_idx on public.party_join_requests (party_id, status);

-- 변경 이력 (쓰기는 서버 함수만)
create table public.audit_logs (
  id           bigint generated always as identity primary key,
  party_id     uuid references public.parties (id) on delete set null,
  actor_id     uuid,
  action       text not null,
  target_type  text,
  target_id    text,
  before       jsonb,
  after        jsonb,
  created_at   timestamptz not null default now()
);
create index audit_logs_party_idx on public.audit_logs (party_id, created_at desc);
