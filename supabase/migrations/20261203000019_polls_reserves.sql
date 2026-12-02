-- 일정 후보 투표, 예비 인원 명단
-- 읽기는 공대원, 쓰기는 모두 RPC로만 합니다.

-- 알림 종류에 투표 추가
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('SCHEDULE_NEW', 'SCHEDULE_CANCELLED', 'ANNOUNCEMENT', 'JOIN_REQUEST', 'JOIN_APPROVED', 'JOIN_REJECTED',
   'RAID_CLEAR', 'ATTENDANCE_REMINDER', 'SCHEDULE_SOON', 'POLL_NEW'));

-- ── 일정 후보 투표 ─────────────────────────────────────────────────────
create table public.schedule_polls (
  id            uuid primary key default gen_random_uuid(),
  party_id      uuid not null references public.parties(id) on delete cascade,
  title         text not null check (char_length(title) between 1 and 60),
  note          text check (char_length(note) <= 300),
  status        text not null default 'OPEN' check (status in ('OPEN', 'CLOSED', 'CONFIRMED')),
  schedule_id   uuid references public.schedules(id) on delete set null,
  confirmed_option uuid,
  created_by    uuid references public.profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);
create index schedule_polls_party_idx on public.schedule_polls (party_id, created_at desc);

create table public.schedule_poll_options (
  id       uuid primary key default gen_random_uuid(),
  poll_id  uuid not null references public.schedule_polls(id) on delete cascade,
  start_at timestamptz not null,
  end_at   timestamptz not null,
  check (end_at > start_at and end_at <= start_at + interval '24 hours'),
  unique (poll_id, start_at)
);

create table public.schedule_poll_votes (
  option_id  uuid not null references public.schedule_poll_options(id) on delete cascade,
  poll_id    uuid not null references public.schedule_polls(id) on delete cascade,
  user_id    uuid not null references public.profiles(id) on delete cascade,
  answer     text not null check (answer in ('YES', 'MAYBE', 'NO')),
  updated_at timestamptz not null default now(),
  primary key (option_id, user_id)
);
create index schedule_poll_votes_poll_idx on public.schedule_poll_votes (poll_id);

alter table public.schedule_polls        enable row level security;
alter table public.schedule_poll_options enable row level security;
alter table public.schedule_poll_votes   enable row level security;
grant select on public.schedule_polls, public.schedule_poll_options, public.schedule_poll_votes to authenticated;
create policy schedule_polls_select on public.schedule_polls for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy schedule_poll_options_select on public.schedule_poll_options for select to authenticated
  using (exists (select 1 from public.schedule_polls p where p.id = poll_id
                  and (private.is_party_member(p.party_id) or private.is_platform_admin())));
create policy schedule_poll_votes_select on public.schedule_poll_votes for select to authenticated
  using (exists (select 1 from public.schedule_polls p where p.id = poll_id
                  and (private.is_party_member(p.party_id) or private.is_platform_admin())));

-- 후보는 2~10개, 모두 미래여야 합니다. p_options 예: [{"start":"2026-12-10T12:00:00Z","end":"2026-12-10T15:00:00Z"}]
create function public.create_poll(p_party uuid, p_title text, p_note text, p_options jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  v_title text := btrim(coalesce(p_title, ''));
  v_opt jsonb;
  v_n integer;
begin
  perform private.assert_can(p_party, 'SCHEDULE_EDIT');
  if char_length(v_title) < 1 then raise exception 'title required' using errcode = '22023'; end if;
  if jsonb_typeof(p_options) <> 'array' then raise exception 'invalid options' using errcode = '22023'; end if;
  v_n := jsonb_array_length(p_options);
  if v_n < 2 or v_n > 10 then raise exception 'invalid options' using errcode = '22023'; end if;
  if (select count(*) from public.schedule_polls where party_id = p_party and status = 'OPEN') >= 5 then
    raise exception 'too many open polls' using errcode = 'P0001';
  end if;

  insert into public.schedule_polls (party_id, title, note, created_by)
  values (p_party, v_title, nullif(btrim(p_note), ''), auth.uid()) returning id into v_id;

  for v_opt in select * from jsonb_array_elements(p_options) loop
    if (v_opt ->> 'start')::timestamptz <= now() then raise exception 'option in the past' using errcode = '22023'; end if;
    insert into public.schedule_poll_options (poll_id, start_at, end_at)
    values (v_id, (v_opt ->> 'start')::timestamptz, (v_opt ->> 'end')::timestamptz);
  end loop;

  perform private.write_audit(p_party, 'poll.create', 'poll', v_id::text, null, jsonb_build_object('title', v_title, 'options', v_n));
  perform private.notify_members(p_party, auth.uid(), 'POLL_NEW', '일정 투표: ' || v_title,
    '가능한 시간을 골라 주세요.', '/parties/' || p_party || '/polls/' || v_id);
  return v_id;
end $$;

-- 내 응답을 한 번에 저장합니다. p_answers 예: {"<option id>": "YES", "<option id>": "NO"}
create function public.submit_poll_votes(p_poll uuid, p_answers jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_poll public.schedule_polls;
  v_key text;
  v_val text;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into v_poll from public.schedule_polls where id = p_poll;
  if not found or not private.is_party_member(v_poll.party_id) then raise exception 'poll not found' using errcode = 'P0002'; end if;
  if v_poll.status <> 'OPEN' then raise exception 'poll closed' using errcode = 'P0001'; end if;
  if jsonb_typeof(p_answers) <> 'object' then raise exception 'invalid answers' using errcode = '22023'; end if;

  for v_key, v_val in select key, value #>> '{}' from jsonb_each(p_answers) loop
    if v_val not in ('YES', 'MAYBE', 'NO') then raise exception 'invalid answers' using errcode = '22023'; end if;
    if not exists (select 1 from public.schedule_poll_options o where o.id = v_key::uuid and o.poll_id = p_poll) then
      raise exception 'invalid answers' using errcode = '22023';
    end if;
    insert into public.schedule_poll_votes (option_id, poll_id, user_id, answer)
    values (v_key::uuid, p_poll, auth.uid(), v_val)
    on conflict (option_id, user_id) do update set answer = excluded.answer, updated_at = now();
  end loop;
end $$;

create function public.close_poll(p_poll uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_poll public.schedule_polls;
begin
  select * into v_poll from public.schedule_polls where id = p_poll;
  if not found then raise exception 'poll not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_poll.party_id, 'SCHEDULE_EDIT');
  if v_poll.status <> 'OPEN' then raise exception 'poll closed' using errcode = 'P0001'; end if;
  update public.schedule_polls set status = 'CLOSED' where id = p_poll;
end $$;

create function public.delete_poll(p_poll uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_poll public.schedule_polls;
begin
  select * into v_poll from public.schedule_polls where id = p_poll;
  if not found then raise exception 'poll not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_poll.party_id, 'SCHEDULE_EDIT');
  delete from public.schedule_polls where id = p_poll;
  perform private.write_audit(v_poll.party_id, 'poll.delete', 'poll', p_poll::text, jsonb_build_object('title', v_poll.title), null);
end $$;

-- 후보 하나를 골라 일정으로 확정합니다. 일정이 만들어지면 공대원에게 새 일정 알림이 갑니다.
create function public.confirm_poll(p_poll uuid, p_option uuid, p_content_type public.party_type) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_poll public.schedule_polls;
  v_opt public.schedule_poll_options;
  v_sched uuid;
begin
  select * into v_poll from public.schedule_polls where id = p_poll;
  if not found then raise exception 'poll not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_poll.party_id, 'SCHEDULE_EDIT');
  if v_poll.status = 'CONFIRMED' then raise exception 'poll already confirmed' using errcode = 'P0001'; end if;
  select * into v_opt from public.schedule_poll_options where id = p_option and poll_id = p_poll;
  if not found then raise exception 'invalid answers' using errcode = '22023'; end if;
  if v_opt.start_at <= now() then raise exception 'option in the past' using errcode = '22023'; end if;

  v_sched := public.create_schedule(v_poll.party_id, v_poll.title, p_content_type, v_opt.start_at, v_opt.end_at,
                                    null, v_poll.note);
  update public.schedule_polls set status = 'CONFIRMED', schedule_id = v_sched, confirmed_option = p_option where id = p_poll;
  perform private.write_audit(v_poll.party_id, 'poll.confirm', 'poll', p_poll::text, null,
                              jsonb_build_object('title', v_poll.title, 'start_at', v_opt.start_at));
  return v_sched;
end $$;

-- ── 예비 인원 ──────────────────────────────────────────────────────────
-- 공대원이거나, 이름만 적어 두는 외부 인원일 수 있습니다.
create table public.party_reserves (
  id           uuid primary key default gen_random_uuid(),
  party_id     uuid not null references public.parties(id) on delete cascade,
  user_id      uuid references public.profiles(id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 30),
  job_codes    text[] not null default '{}',
  note         text check (char_length(note) <= 100),
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  check (user_id is not null or display_name is not null)
);
create unique index party_reserves_user_uq on public.party_reserves (party_id, user_id) where user_id is not null;
create index party_reserves_party_idx on public.party_reserves (party_id);
alter table public.party_reserves enable row level security;
grant select on public.party_reserves to authenticated;
create policy party_reserves_select on public.party_reserves for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());

create function public.save_reserve(p_party uuid, p_id uuid, p_user uuid, p_name text, p_jobs text[], p_note text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_jobs text[] := coalesce(p_jobs, '{}');
begin
  perform private.assert_can(p_party, 'ROSTER_EDIT');
  if p_user is null and v_name is null then raise exception 'name required' using errcode = '22023'; end if;
  if p_user is not null and not exists (select 1 from public.party_members where party_id = p_party and user_id = p_user) then
    raise exception 'new owner must be a member' using errcode = 'P0002';
  end if;
  if exists (select 1 from unnest(v_jobs) c where c not in (select code from public.jobs)) then
    raise exception 'invalid job code' using errcode = '22023';
  end if;
  if cardinality(v_jobs) > 6 then raise exception 'invalid job code' using errcode = '22023'; end if;

  if v_id is null then
    if (select count(*) from public.party_reserves where party_id = p_party) >= 20 then
      raise exception 'too many reserves' using errcode = 'P0001';
    end if;
    insert into public.party_reserves (party_id, user_id, display_name, job_codes, note, created_by)
    values (p_party, p_user, case when p_user is null then v_name end, v_jobs, nullif(btrim(p_note), ''), auth.uid())
    returning id into v_id;
  else
    update public.party_reserves set user_id = p_user, display_name = case when p_user is null then v_name end,
           job_codes = v_jobs, note = nullif(btrim(p_note), '')
     where id = v_id and party_id = p_party;
    if not found then raise exception 'reserve not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

-- 공대를 떠나거나 추방된 사람은 예비 명단에서도 빠집니다.
create function private.trg_member_removed_reserve() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.party_reserves where party_id = old.party_id and user_id = old.user_id;
  return old;
end $$;
create trigger party_members_remove_reserve after delete on public.party_members
  for each row execute function private.trg_member_removed_reserve();

create function public.delete_reserve(p_reserve uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_party uuid;
begin
  select party_id into v_party from public.party_reserves where id = p_reserve;
  if not found then raise exception 'reserve not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_party, 'ROSTER_EDIT');
  delete from public.party_reserves where id = p_reserve;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text) from authenticated;
