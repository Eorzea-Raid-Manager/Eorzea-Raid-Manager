-- Phase 3-B: 앱 안 알림 센터
-- 알림은 트리거가 만들고, 클라이언트는 자기 알림을 읽고 '읽음' 표시만 할 수 있습니다.

create table public.notifications (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null references public.profiles(id) on delete cascade,
  party_id   uuid references public.parties(id) on delete cascade,
  kind       text not null check (kind in
    ('SCHEDULE_NEW', 'SCHEDULE_CANCELLED', 'ANNOUNCEMENT', 'JOIN_REQUEST', 'JOIN_APPROVED', 'JOIN_REJECTED', 'RAID_CLEAR')),
  title      text not null check (char_length(title) <= 120),
  body       text check (char_length(body) <= 300),
  link       text check (char_length(link) <= 200 and link ~ '^/'),
  read_at    timestamptz,
  created_at timestamptz not null default now()
);
create index notifications_user_idx on public.notifications (user_id, created_at desc);
create index notifications_unread_idx on public.notifications (user_id) where read_at is null;

alter table public.notifications enable row level security;
grant select on public.notifications to authenticated;
create policy notifications_select on public.notifications for select to authenticated using (user_id = auth.uid());

-- ── 내부 도우미 ───────────────────────────────────────────────────────
create function private.notify_members(p_party uuid, p_exclude uuid, p_kind text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, party_id, kind, title, body, link)
  select m.user_id, p_party, p_kind, p_title, left(p_body, 300), p_link
    from public.party_members m
   where m.party_id = p_party and m.user_id is distinct from p_exclude
$$;

create function private.notify_managers(p_party uuid, p_exclude uuid, p_kind text, p_title text, p_body text, p_link text)
returns void language sql security definer set search_path = '' as $$
  insert into public.notifications (user_id, party_id, kind, title, body, link)
  select m.user_id, p_party, p_kind, p_title, left(p_body, 300), p_link
    from public.party_members m
   where m.party_id = p_party and m.user_id is distinct from p_exclude
     and (m.role = 'OWNER' or (m.role = 'SUB_LEADER' and coalesce((
           select pp.granted from public.party_permissions pp
            where pp.party_id = p_party and pp.feature_key = 'MEMBER_MANAGE'), false)))
$$;

-- ── 트리거 ────────────────────────────────────────────────────────────
-- 반복 일정은 가장 빠른 회차에서만 알립니다. (여러 행이 한 번에 들어와도, 회차를 더 늘려도 한 번만)
create function private.trg_schedule_new() returns trigger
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
  return new;
end $$;
create trigger schedules_notify_new after insert on public.schedules
  for each row execute function private.trg_schedule_new();

create function private.trg_schedule_cancel() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.is_cancelled and not old.is_cancelled then
    perform private.notify_members(new.party_id, auth.uid(), 'SCHEDULE_CANCELLED', '일정 취소: ' || new.title,
      new.cancel_reason, '/parties/' || new.party_id || '/schedules/' || new.id);
  end if;
  return new;
end $$;
create trigger schedules_notify_cancel after update of is_cancelled on public.schedules
  for each row execute function private.trg_schedule_cancel();

create function private.trg_announcement_new() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform private.notify_members(new.party_id, auth.uid(), 'ANNOUNCEMENT', '새 공지: ' || new.title, new.body,
    '/parties/' || new.party_id || '/announcements');
  return new;
end $$;
create trigger announcements_notify after insert on public.announcements
  for each row execute function private.trg_announcement_new();

create function private.trg_join_request_new() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_nick text;
begin
  select nickname into v_nick from public.profiles where id = new.user_id;
  perform private.notify_managers(new.party_id, new.user_id, 'JOIN_REQUEST',
    coalesce(v_nick, '누군가') || '님이 가입을 신청했어요', new.message, '/parties/' || new.party_id || '/members');
  return new;
end $$;
create trigger join_requests_notify_new after insert on public.party_join_requests
  for each row execute function private.trg_join_request_new();

create function private.trg_join_request_decided() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  if old.status = 'PENDING' and new.status in ('APPROVED', 'REJECTED') then
    select name into v_name from public.parties where id = new.party_id;
    insert into public.notifications (user_id, party_id, kind, title, link)
    values (new.user_id, case when new.status = 'APPROVED' then new.party_id end,
            case when new.status = 'APPROVED' then 'JOIN_APPROVED' else 'JOIN_REJECTED' end,
            coalesce(v_name, '공대') || (case when new.status = 'APPROVED' then ' 가입이 승인됐어요' else ' 가입이 거절됐어요' end),
            case when new.status = 'APPROVED' then '/parties/' || new.party_id end);
  end if;
  return new;
end $$;
create trigger join_requests_notify_decided after update of status on public.party_join_requests
  for each row execute function private.trg_join_request_decided();

create function private.trg_raid_clear() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'CLEAR' and old.status <> 'CLEAR' then
    perform private.notify_members(new.party_id, null, 'RAID_CLEAR',
      new.raid_name || (case when new.floor is not null then ' ' || new.floor || '층' else '' end) || ' 클리어!',
      null, '/parties/' || new.party_id || '/raids');
  end if;
  return new;
end $$;
create trigger raid_progress_notify_clear after update of status on public.raid_progress
  for each row execute function private.trg_raid_clear();

-- ── 읽음 처리 ─────────────────────────────────────────────────────────
create function public.mark_notification_read(p_id uuid) returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where id = p_id and user_id = auth.uid() and read_at is null
$$;

create function public.mark_all_notifications_read() returns void
language sql security definer set search_path = '' as $$
  update public.notifications set read_at = now() where user_id = auth.uid() and read_at is null
$$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
