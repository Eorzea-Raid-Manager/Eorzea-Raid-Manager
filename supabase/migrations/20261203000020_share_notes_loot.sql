-- 로스터 공유 링크, 레이드 메모, 장비 분배 기록, 직업 아이콘 주소

-- ── 직업 아이콘 ────────────────────────────────────────────────────────
-- 게임 데이터(XIVAPI)의 직업 아이콘 주소입니다. 이미지가 열리지 않으면 화면에서 직업 약어로 대신 보여 줍니다.
update public.jobs set icon_url = 'https://v2.xivapi.com/api/asset?path=ui%2Ficon%2F062000%2F062' || v.n || '.tex&format=png'
  from (values ('PLD', '119'), ('WAR', '121'), ('DRK', '132'), ('GNB', '137'),
               ('WHM', '124'), ('SCH', '128'), ('AST', '133'), ('SGE', '140'),
               ('MNK', '120'), ('DRG', '122'), ('NIN', '130'), ('SAM', '134'), ('RPR', '139'), ('VPR', '141'),
               ('BRD', '123'), ('MCH', '131'), ('DNC', '138'),
               ('BLM', '125'), ('SMN', '127'), ('RDM', '135'), ('PCT', '142')) as v(code, n)
 where public.jobs.code = v.code and public.jobs.icon_url is null;

-- ── 로스터 공유 링크 ───────────────────────────────────────────────────
-- 로그인 없이 볼 수 있는 읽기 전용 링크. 닉네임과 직업만 보이고, 만료·폐기할 수 있습니다.
create table public.roster_shares (
  id          uuid primary key default gen_random_uuid(),
  party_id    uuid not null references public.parties(id) on delete cascade,
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  token       text not null unique default replace(gen_random_uuid()::text, '-', ''),
  created_by  uuid references public.profiles(id) on delete set null,
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  created_at  timestamptz not null default now()
);
create index roster_shares_schedule_idx on public.roster_shares (schedule_id);
alter table public.roster_shares enable row level security;
grant select on public.roster_shares to authenticated;
-- 링크 주소는 관리 권한이 있는 사람만 봅니다. (토큰이 곧 열쇠이므로 일반 공대원에게는 숨깁니다)
create policy roster_shares_select on public.roster_shares for select to authenticated
  using (private.has_party_permission(party_id, 'ROSTER_EDIT'));

-- 이미 쓸 수 있는 링크가 있으면 그대로 돌려주고, 없으면 새로 만듭니다.
create function public.create_roster_share(p_schedule uuid, p_hours integer default 168) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_party uuid;
  v_token text;
begin
  select party_id into v_party from public.schedules where id = p_schedule;
  if not found then raise exception 'schedule not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_party, 'ROSTER_EDIT');
  if p_hours < 1 or p_hours > 720 then raise exception 'invalid hours' using errcode = '22023'; end if;

  select token into v_token from public.roster_shares
   where schedule_id = p_schedule and revoked_at is null and expires_at > now()
   order by created_at desc limit 1;
  if v_token is not null then return v_token; end if;

  insert into public.roster_shares (party_id, schedule_id, expires_at, created_by)
  values (v_party, p_schedule, now() + make_interval(hours => p_hours), auth.uid())
  returning token into v_token;
  perform private.write_audit(v_party, 'roster.share', 'schedule', p_schedule::text, null, jsonb_build_object('hours', p_hours));
  return v_token;
end $$;

create function public.revoke_roster_share(p_schedule uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_party uuid;
begin
  select party_id into v_party from public.schedules where id = p_schedule;
  if not found then raise exception 'schedule not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_party, 'ROSTER_EDIT');
  update public.roster_shares set revoked_at = now() where schedule_id = p_schedule and revoked_at is null;
end $$;

-- 로그인 없이 호출합니다. 유효한 토큰이 아니면 이유를 알려 주지 않고 같은 오류를 돌려줍니다.
create function public.get_shared_roster(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_share public.roster_shares;
  v_result jsonb;
begin
  select * into v_share from public.roster_shares
   where token = p_token and revoked_at is null and expires_at > now();
  if not found then raise exception 'share not found' using errcode = 'P0002'; end if;

  select jsonb_build_object(
    'party_name', p.name,
    'title', s.title,
    'content_type', s.content_type,
    'start_at', s.start_at,
    'end_at', s.end_at,
    'cancelled', s.is_cancelled,
    'expires_at', v_share.expires_at,
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', rp.code, 'label', rp.label_ko, 'kind', rp.kind,
               'name', coalesce(a.substitute_name, pr.nickname),
               'job', a.job_code, 'job_name', j.name_ko, 'job_role', j.role, 'icon_url', j.icon_url,
               'is_substitute', a.is_substitute)
             order by rp.sort_order)
        from public.roster_positions rp
        left join public.roster_assignments a on a.schedule_id = s.id and a.position_code = rp.code
        left join public.profiles pr on pr.id = a.member_user_id
        left join public.jobs j on j.code = a.job_code), '[]'::jsonb))
    into v_result
    from public.schedules s join public.parties p on p.id = s.party_id
   where s.id = v_share.schedule_id;
  return v_result;
end $$;

-- ── 레이드 메모 ────────────────────────────────────────────────────────
alter table public.raid_progress add column notes text check (char_length(notes) <= 2000);

create function public.save_raid_notes(p_id uuid, p_notes text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_party uuid;
begin
  select party_id into v_party from public.raid_progress where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_party, 'RAID_EDIT');
  update public.raid_progress set notes = nullif(btrim(p_notes), ''), updated_by = auth.uid() where id = p_id;
end $$;

-- ── 장비 분배 기록 ─────────────────────────────────────────────────────
create table public.loot_records (
  id                uuid primary key default gen_random_uuid(),
  party_id          uuid not null references public.parties(id) on delete cascade,
  raid_progress_id  uuid references public.raid_progress(id) on delete set null,
  floor             smallint check (floor between 1 and 20),
  item_name         text not null check (char_length(item_name) between 1 and 60),
  slot              text not null check (slot in ('WEAPON', 'HEAD', 'BODY', 'HANDS', 'LEGS', 'FEET', 'EARRING',
                                                  'NECKLACE', 'BRACELET', 'RING', 'MATERIAL', 'TOKEN', 'OTHER')),
  recipient_user_id uuid references public.profiles(id) on delete set null,
  recipient_name    text not null check (char_length(recipient_name) between 1 and 30),
  obtained_on       date not null,
  note              text check (char_length(note) <= 100),
  created_by        uuid references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now()
);
create index loot_records_party_idx on public.loot_records (party_id, obtained_on desc, created_at desc);
alter table public.loot_records enable row level security;
grant select on public.loot_records to authenticated;
create policy loot_records_select on public.loot_records for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());

-- 받은 사람은 공대원이어야 하며, 닉네임을 기록에 함께 남깁니다. (이후 탈퇴해도 기록은 이름으로 남음)
create function public.save_loot(
  p_party uuid, p_id uuid, p_progress uuid, p_floor smallint, p_item text, p_slot text,
  p_recipient uuid, p_date date, p_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_nick text;
  v_item text := btrim(coalesce(p_item, ''));
begin
  perform private.assert_can(p_party, 'RAID_EDIT');
  if char_length(v_item) < 1 then raise exception 'item required' using errcode = '22023'; end if;
  select pr.nickname into v_nick from public.party_members m join public.profiles pr on pr.id = m.user_id
   where m.party_id = p_party and m.user_id = p_recipient;
  if v_nick is null then raise exception 'new owner must be a member' using errcode = 'P0002'; end if;
  if p_progress is not null and not exists (select 1 from public.raid_progress where id = p_progress and party_id = p_party) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if p_date > (now() at time zone 'Asia/Seoul')::date + 1 then raise exception 'date in the future' using errcode = '22023'; end if;

  if v_id is null then
    insert into public.loot_records (party_id, raid_progress_id, floor, item_name, slot, recipient_user_id, recipient_name, obtained_on, note, created_by)
    values (p_party, p_progress, p_floor, v_item, p_slot, p_recipient, v_nick, p_date, nullif(btrim(p_note), ''), auth.uid())
    returning id into v_id;
  else
    update public.loot_records set raid_progress_id = p_progress, floor = p_floor, item_name = v_item, slot = p_slot,
           recipient_user_id = p_recipient, recipient_name = v_nick, obtained_on = p_date, note = nullif(btrim(p_note), '')
     where id = v_id and party_id = p_party;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create function public.delete_loot(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_party uuid;
begin
  select party_id into v_party from public.loot_records where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_party, 'RAID_EDIT');
  delete from public.loot_records where id = p_id;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text) from authenticated;
