-- Phase 3-D: 디스코드 알림, 자동 리마인더
-- 웹훅 주소는 비밀입니다. 클라이언트는 읽을 수 없고(테이블 select 권한 없음), 서버 함수(service_role)만 읽습니다.

create table public.discord_integrations (
  party_id    uuid primary key references public.parties(id) on delete cascade,
  webhook_url text not null check (webhook_url ~ '^https://(discord|discordapp)\.com/api/webhooks/[0-9]+/[A-Za-z0-9_-]+$'),
  enabled     boolean not null default true,
  updated_by  uuid references public.profiles(id) on delete set null,
  updated_at  timestamptz not null default now()
);
alter table public.discord_integrations enable row level security;   -- 정책 없음 + grant 없음 = 클라이언트 접근 불가

create type public.delivery_status as enum ('PENDING', 'SENT', 'FAILED');

create table public.notification_deliveries (
  id              uuid primary key default gen_random_uuid(),
  party_id        uuid not null references public.parties(id) on delete cascade,
  kind            text not null,
  content         text not null check (char_length(content) <= 1900),
  status          public.delivery_status not null default 'PENDING',
  attempts        smallint not null default 0,
  last_error      text check (char_length(last_error) <= 300),
  next_attempt_at timestamptz not null default now(),
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
create index deliveries_queue_idx on public.notification_deliveries (next_attempt_at) where status = 'PENDING';
create index deliveries_party_idx on public.notification_deliveries (party_id, created_at desc);
alter table public.notification_deliveries enable row level security;
grant select on public.notification_deliveries to authenticated;
create policy deliveries_select on public.notification_deliveries for select to authenticated
  using (private.has_party_permission(party_id, 'DISCORD_NOTIFY'));

-- 같은 일정에 같은 종류의 리마인더는 한 번만
create table public.attendance_reminders (
  schedule_id uuid not null references public.schedules(id) on delete cascade,
  kind        text not null check (kind in ('UNRESPONDED', 'START_SOON')),
  created_at  timestamptz not null default now(),
  primary key (schedule_id, kind)
);
alter table public.attendance_reminders enable row level security;

alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('SCHEDULE_NEW', 'SCHEDULE_CANCELLED', 'ANNOUNCEMENT', 'JOIN_REQUEST', 'JOIN_APPROVED', 'JOIN_REJECTED',
   'RAID_CLEAR', 'ATTENDANCE_REMINDER', 'SCHEDULE_SOON'));

-- ── 설정 (공대장 또는 DISCORD_NOTIFY 권한) ───────────────────────────
create function public.save_discord_integration(p_party uuid, p_webhook text, p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_can(p_party, 'DISCORD_NOTIFY');
  if btrim(coalesce(p_webhook, '')) = '' then
    -- 주소를 비워 두면 기존 주소는 그대로 두고 켜기/끄기만 바꿉니다.
    update public.discord_integrations set enabled = p_enabled, updated_by = auth.uid(), updated_at = now()
     where party_id = p_party;
    if not found then raise exception 'webhook required' using errcode = '22023'; end if;
  else
    insert into public.discord_integrations (party_id, webhook_url, enabled, updated_by)
    values (p_party, btrim(p_webhook), p_enabled, auth.uid())
    on conflict (party_id) do update
      set webhook_url = excluded.webhook_url, enabled = excluded.enabled, updated_by = auth.uid(), updated_at = now();
  end if;
  perform private.write_audit(p_party, 'discord.update', 'discord', p_party::text, null, jsonb_build_object('enabled', p_enabled));
end $$;

create function public.delete_discord_integration(p_party uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.assert_can(p_party, 'DISCORD_NOTIFY');
  delete from public.discord_integrations where party_id = p_party;
  perform private.write_audit(p_party, 'discord.delete', 'discord', p_party::text, null, null);
end $$;

-- 주소 자체는 돌려주지 않고, 설정 여부와 끝 4자리만 보여 줍니다.
create function public.get_discord_status(p_party uuid) returns table (configured boolean, enabled boolean, hint text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not private.has_party_permission(p_party, 'DISCORD_NOTIFY') then raise exception 'forbidden' using errcode = '42501'; end if;
  return query select true, d.enabled, '…' || right(d.webhook_url, 4) from public.discord_integrations d where d.party_id = p_party;
  if not found then return query select false, false, null::text; end if;
end $$;

create function public.retry_delivery(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare d public.notification_deliveries;
begin
  select * into d from public.notification_deliveries where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(d.party_id, 'DISCORD_NOTIFY');
  update public.notification_deliveries set status = 'PENDING', attempts = 0, next_attempt_at = now() where id = p_id and status = 'FAILED';
end $$;

-- ── 대기열 ────────────────────────────────────────────────────────────
create function private.enqueue_discord(p_party uuid, p_kind text, p_content text) returns void
language sql security definer set search_path = '' as $$
  insert into public.notification_deliveries (party_id, kind, content)
  select p_party, p_kind, left(p_content, 1900)
   where exists (select 1 from public.discord_integrations where party_id = p_party and enabled)
$$;

create function private.kst(p_ts timestamptz) returns text
language sql immutable set search_path = '' as $$
  select to_char(p_ts at time zone 'Asia/Seoul', 'MM/DD HH24:MI')
$$;

-- 3-B의 트리거 함수에 디스코드 전송을 더합니다.
create or replace function private.trg_schedule_new() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.recurrence_id is not null and exists (
       select 1 from public.schedules where recurrence_id = new.recurrence_id and id <> new.id
          and (start_at, id) < (new.start_at, new.id)) then
    return new;
  end if;
  perform private.notify_members(new.party_id, auth.uid(), 'SCHEDULE_NEW', '새 일정: ' || new.title,
    case when new.recurrence_id is not null then '반복 일정이 등록됐어요. 참석 여부를 알려 주세요.' else '참석 여부를 알려 주세요.' end,
    '/parties/' || new.party_id || '/schedules/' || new.id);
  perform private.enqueue_discord(new.party_id, 'SCHEDULE_NEW',
    '새 일정: ' || new.title || E'\n' || private.kst(new.start_at) || ' (KST)' ||
    case when new.recurrence_id is not null then E'\n반복 일정이에요.' else '' end);
  return new;
end $$;

create or replace function private.trg_schedule_cancel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_cancelled and not old.is_cancelled then
    perform private.notify_members(new.party_id, auth.uid(), 'SCHEDULE_CANCELLED', '일정 취소: ' || new.title,
      new.cancel_reason, '/parties/' || new.party_id || '/schedules/' || new.id);
    perform private.enqueue_discord(new.party_id, 'SCHEDULE_CANCELLED',
      '일정이 취소됐어요: ' || new.title || ' (' || private.kst(new.start_at) || ')' ||
      coalesce(E'\n사유: ' || new.cancel_reason, ''));
  end if;
  return new;
end $$;

create or replace function private.trg_announcement_new() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify_members(new.party_id, auth.uid(), 'ANNOUNCEMENT', '새 공지: ' || new.title, new.body,
    '/parties/' || new.party_id || '/announcements');
  perform private.enqueue_discord(new.party_id, 'ANNOUNCEMENT', '공지: ' || new.title || E'\n' || left(new.body, 500));
  return new;
end $$;

create or replace function private.trg_raid_clear() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'CLEAR' and old.status <> 'CLEAR' then
    perform private.notify_members(new.party_id, null, 'RAID_CLEAR',
      new.raid_name || (case when new.floor is not null then ' ' || new.floor || '층' else '' end) || ' 클리어!',
      null, '/parties/' || new.party_id || '/raids');
    perform private.enqueue_discord(new.party_id, 'RAID_CLEAR',
      new.raid_name || (case when new.floor is not null then ' ' || new.floor || '층' else '' end) || ' 클리어! 수고하셨어요.');
  end if;
  return new;
end $$;

-- ── 자동 리마인더 ─────────────────────────────────────────────────────
-- 주기적으로(예: 5분마다) 호출해도 안전합니다. 같은 일정·종류는 한 번만 보냅니다.
--  · UNRESPONDED: 시작 24시간 안으로 들어온 일정 중, 아직 응답하지 않은 공대원에게
--  · START_SOON : 시작 1시간 안으로 들어온 일정을, 참석·부분 참석으로 답한 공대원에게
create function private.run_reminders() returns integer
language plpgsql security definer set search_path = '' as $$
declare
  s record;
  v_names text;
  v_count integer := 0;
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
  return v_count;
end $$;

-- ── 전송기(Edge Function)가 호출하는 함수: service_role 전용 ────────────
create function public.dispatch_run_reminders() returns integer
language sql security definer set search_path = '' as $$ select private.run_reminders() $$;

-- 대기 중인 알림을 최대 p_limit개 가져옵니다. 가져온 항목은 2분 동안 다른 전송기가 가져가지 못합니다.
create function public.dispatch_claim(p_limit integer default 20)
returns table (id uuid, content text, webhook_url text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with picked as (
    select d.id from public.notification_deliveries d
     where d.status = 'PENDING' and d.next_attempt_at <= now()
     order by d.created_at limit least(greatest(p_limit, 1), 50) for update skip locked),
  upd as (
    update public.notification_deliveries d set next_attempt_at = now() + interval '2 minutes'
      from picked where d.id = picked.id returning d.id, d.content, d.party_id)
  select upd.id, upd.content, i.webhook_url
    from upd left join public.discord_integrations i on i.party_id = upd.party_id and i.enabled;
end $$;

-- 결과 기록. 실패하면 늦춰서 다시 시도하고, 5번 실패하면 FAILED로 두어 화면에서 수동 재시도할 수 있게 합니다.
create function public.dispatch_report(p_id uuid, p_ok boolean, p_error text default null) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_ok then
    update public.notification_deliveries set status = 'SENT', sent_at = now(), last_error = null, attempts = attempts + 1 where id = p_id;
  else
    update public.notification_deliveries
       set attempts = attempts + 1, last_error = left(p_error, 300),
           status = case when attempts + 1 >= 5 then 'FAILED'::public.delivery_status else 'PENDING' end,
           next_attempt_at = now() + make_interval(mins => (attempts + 1) * (attempts + 1))
     where id = p_id;
  end if;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
-- 위의 일괄 허용에서 전송기용 함수는 다시 뺍니다.
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text) from authenticated;
grant execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text) to service_role;
