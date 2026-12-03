-- 문의·버그 신고: 로그인한 사용자가 쓰고, 운영자가 사이트 안에서 답합니다.
-- 테이블은 직접 읽고 쓸 수 없고(RLS 켜고 정책 없음), 모든 접근은 함수로만 합니다.
-- 첨부 파일은 비공개 버킷 inquiries에 두고(27번 마이그레이션), 여기에는 경로만 저장합니다.

-- 알림 종류에 문의 답변 추가
alter table public.notifications drop constraint notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in
  ('SCHEDULE_NEW', 'SCHEDULE_CANCELLED', 'ANNOUNCEMENT', 'JOIN_REQUEST', 'JOIN_APPROVED', 'JOIN_REJECTED',
   'RAID_CLEAR', 'ATTENDANCE_REMINDER', 'SCHEDULE_SOON', 'POLL_NEW', 'INQUIRY_REPLY'));

create table public.inquiries (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references public.profiles(id) on delete cascade,
  type        text not null check (type in ('BUG', 'QUESTION', 'SUGGESTION', 'ACCOUNT')),
  title       text not null check (char_length(title) between 1 and 100),
  body        text not null check (char_length(body) between 1 and 2000),
  context     jsonb not null default '{}'::jsonb,        -- 화면 주소, 브라우저 종류 (사용자가 끌 수 있음)
  status      text not null default 'OPEN' check (status in ('OPEN', 'REVIEWING', 'ANSWERED', 'CLOSED')),
  resolved_at timestamptz,                               -- 답변 완료/종료된 시각. 1년 뒤 삭제 기준
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index inquiries_user_idx on public.inquiries (user_id, created_at desc);
create index inquiries_status_idx on public.inquiries (status, created_at desc);
create index inquiries_resolved_idx on public.inquiries (resolved_at) where resolved_at is not null;

-- 이어서 적은 글과 운영자 답변
create table public.inquiry_messages (
  id         uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.inquiries(id) on delete cascade,
  is_staff   boolean not null,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index inquiry_messages_idx on public.inquiry_messages (inquiry_id, created_at);

create table public.inquiry_attachments (
  id         uuid primary key default gen_random_uuid(),
  inquiry_id uuid not null references public.inquiries(id) on delete cascade,
  path       text not null unique check (char_length(path) <= 200),
  file_name  text not null check (char_length(file_name) between 1 and 120),
  mime_type  text not null check (mime_type in ('image/png', 'image/jpeg', 'image/webp')),
  size_bytes integer not null check (size_bytes between 1 and 5242880),
  created_at timestamptz not null default now()
);
create index inquiry_attachments_idx on public.inquiry_attachments (inquiry_id);

-- 지워진 첨부의 실제 파일 경로. SQL로는 저장소의 파일이 지워지지 않아서, 관리자가 화면에서 정리합니다.
create table public.storage_cleanup (
  path      text primary key,
  bucket    text not null default 'inquiries',
  queued_at timestamptz not null default now()
);

alter table public.inquiries enable row level security;
alter table public.inquiry_messages enable row level security;
alter table public.inquiry_attachments enable row level security;
alter table public.storage_cleanup enable row level security;
revoke all on public.inquiries, public.inquiry_messages, public.inquiry_attachments, public.storage_cleanup from anon, authenticated;

-- 첨부 행이 사라지면(문의 삭제, 탈퇴, 1년 보관 끝) 파일 경로를 정리 대기열에 넣습니다.
create function private.queue_attachment_cleanup() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.storage_cleanup (path) values (old.path) on conflict do nothing;
  return old;
end $$;
create trigger inquiry_attachments_cleanup before delete on public.inquiry_attachments
  for each row execute function private.queue_attachment_cleanup();

-- ── 사용자: 문의 쓰기 ─────────────────────────────────────────────────
-- p_files: [{"path": "<내 id>/...", "name": "...", "mime": "image/png", "size": 1234}]
create function public.create_inquiry(p_type text, p_title text, p_body text, p_context jsonb, p_files jsonb default '[]')
returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_title text := btrim(coalesce(p_title, ''));
  v_body text := btrim(coalesce(p_body, ''));
  v_id uuid;
  f jsonb;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if p_type is null or p_type not in ('BUG', 'QUESTION', 'SUGGESTION', 'ACCOUNT') then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  if char_length(v_title) not between 1 and 100 then raise exception 'invalid title' using errcode = '22023'; end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'invalid body' using errcode = '22023'; end if;
  if jsonb_typeof(coalesce(p_files, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_files, '[]'::jsonb)) > 3 then
    raise exception 'too many files' using errcode = '22023';
  end if;
  if (select count(*) from public.inquiries where user_id = v_uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'too many inquiries' using errcode = 'P0001';
  end if;

  insert into public.inquiries (user_id, type, title, body, context)
  values (v_uid, p_type, v_title, v_body,
    case when jsonb_typeof(p_context) = 'object'
         then jsonb_build_object('url', left(coalesce(p_context ->> 'url', ''), 200), 'agent', left(coalesce(p_context ->> 'agent', ''), 200))
         else '{}'::jsonb end)
  returning id into v_id;

  for f in select * from jsonb_array_elements(coalesce(p_files, '[]'::jsonb)) loop
    -- 파일은 반드시 내 폴더(<내 id>/…)에 올린 것만 받습니다.
    if (f ->> 'path') is null or split_part(f ->> 'path', '/', 1) <> v_uid::text then
      raise exception 'invalid file path' using errcode = '22023';
    end if;
    insert into public.inquiry_attachments (inquiry_id, path, file_name, mime_type, size_bytes)
    values (v_id, f ->> 'path', left(coalesce(f ->> 'name', 'image'), 120), f ->> 'mime', (f ->> 'size')::integer);
  end loop;
  return v_id;
end $$;

create function public.list_my_inquiries()
returns table (id uuid, type text, title text, status text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select i.id, i.type, i.title, i.status, i.created_at, i.updated_at
    from public.inquiries i where i.user_id = auth.uid()
   order by i.created_at desc limit 100
$$;

-- 한 건의 문의 전체(본문, 대화, 첨부). 본인 것만 볼 수 있습니다.
create function public.get_my_inquiry(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_row public.inquiries;
begin
  select * into v_row from public.inquiries where id = p_id and user_id = auth.uid();
  if not found then raise exception 'inquiry not found' using errcode = 'P0002'; end if;
  return jsonb_build_object(
    'inquiry', jsonb_build_object('id', v_row.id, 'type', v_row.type, 'title', v_row.title, 'body', v_row.body,
      'status', v_row.status, 'created_at', v_row.created_at),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'is_staff', m.is_staff, 'body', m.body, 'created_at', m.created_at)
                                            order by m.created_at) from public.inquiry_messages m where m.inquiry_id = p_id), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'path', a.path, 'file_name', a.file_name, 'size_bytes', a.size_bytes)
                                               order by a.created_at) from public.inquiry_attachments a where a.inquiry_id = p_id), '[]'::jsonb));
end $$;

create function public.add_inquiry_message(p_id uuid, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_row public.inquiries;
begin
  select * into v_row from public.inquiries where id = p_id and user_id = auth.uid();
  if not found then raise exception 'inquiry not found' using errcode = 'P0002'; end if;
  if v_row.status = 'CLOSED' then raise exception 'inquiry closed' using errcode = 'P0001'; end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'invalid body' using errcode = '22023'; end if;
  if (select count(*) from public.inquiry_messages m join public.inquiries i on i.id = m.inquiry_id
       where i.user_id = auth.uid() and not m.is_staff and m.created_at > now() - interval '1 day') >= 20 then
    raise exception 'too many messages' using errcode = 'P0001';
  end if;
  insert into public.inquiry_messages (inquiry_id, is_staff, body) values (p_id, false, v_body);
  -- 답변을 받은 문의에 이어서 쓰면 다시 접수 상태로 돌아가 운영자가 볼 수 있습니다.
  update public.inquiries set status = 'OPEN', resolved_at = null, updated_at = now() where id = p_id;
end $$;

-- ── 운영자 ───────────────────────────────────────────────────────────
create function public.admin_list_inquiries(p_status text default null, p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, type text, title text, status text, nickname text, attachment_count bigint,
               created_at timestamptz, updated_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return query
    select i.id, i.type, i.title, i.status, p.nickname,
           (select count(*) from public.inquiry_attachments a where a.inquiry_id = i.id),
           i.created_at, i.updated_at, count(*) over ()
      from public.inquiries i left join public.profiles p on p.id = i.user_id
     where p_status is null or i.status = p_status
     order by i.created_at desc
     limit least(greatest(coalesce(p_limit, 50), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end $$;

create function public.admin_get_inquiry(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_row public.inquiries; v_nick text;
begin
  perform private.require_platform_admin();
  select * into v_row from public.inquiries where id = p_id;
  if not found then raise exception 'inquiry not found' using errcode = 'P0002'; end if;
  select nickname into v_nick from public.profiles where id = v_row.user_id;
  return jsonb_build_object(
    'inquiry', jsonb_build_object('id', v_row.id, 'type', v_row.type, 'title', v_row.title, 'body', v_row.body,
      'status', v_row.status, 'nickname', v_nick, 'context', v_row.context, 'created_at', v_row.created_at),
    'messages', coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'is_staff', m.is_staff, 'body', m.body, 'created_at', m.created_at)
                                            order by m.created_at) from public.inquiry_messages m where m.inquiry_id = p_id), '[]'::jsonb),
    'attachments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'path', a.path, 'file_name', a.file_name, 'size_bytes', a.size_bytes)
                                               order by a.created_at) from public.inquiry_attachments a where a.inquiry_id = p_id), '[]'::jsonb));
end $$;

-- 답변을 남기고 상태를 바꿉니다. 문의한 사람에게 알림이 갑니다.
create function public.admin_reply_inquiry(p_id uuid, p_body text, p_status text default 'ANSWERED') returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_row public.inquiries;
begin
  perform private.require_platform_admin();
  select * into v_row from public.inquiries where id = p_id;
  if not found then raise exception 'inquiry not found' using errcode = 'P0002'; end if;
  if p_status is null or p_status not in ('REVIEWING', 'ANSWERED', 'CLOSED') then raise exception 'invalid status' using errcode = '22023'; end if;
  if char_length(v_body) not between 1 and 2000 then raise exception 'invalid body' using errcode = '22023'; end if;

  insert into public.inquiry_messages (inquiry_id, is_staff, body) values (p_id, true, v_body);
  update public.inquiries
     set status = p_status, updated_at = now(),
         resolved_at = case when p_status in ('ANSWERED', 'CLOSED') then now() else null end
   where id = p_id;
  insert into public.notifications (user_id, kind, title, body, link)
  values (v_row.user_id, 'INQUIRY_REPLY', '문의에 답변이 달렸어요', left(v_row.title, 100), '/inquiries/' || p_id);
end $$;

-- 답변 없이 상태만 바꿀 때 (확인중으로 표시, 종료 등)
create function public.admin_set_inquiry_status(p_id uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  if p_status is null or p_status not in ('OPEN', 'REVIEWING', 'ANSWERED', 'CLOSED') then raise exception 'invalid status' using errcode = '22023'; end if;
  update public.inquiries
     set status = p_status, updated_at = now(),
         resolved_at = case when p_status in ('ANSWERED', 'CLOSED') then coalesce(resolved_at, now()) else null end
   where id = p_id;
  if not found then raise exception 'inquiry not found' using errcode = 'P0002'; end if;
end $$;

-- 정리 대기 중인 파일 경로 / 정리를 마친 경로 지우기
create function public.admin_list_storage_cleanup() returns table (path text)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return query select c.path from public.storage_cleanup c order by c.queued_at limit 100;
end $$;

create function public.admin_clear_storage_cleanup(p_paths text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  delete from public.storage_cleanup where path = any (p_paths);
end $$;

create function public.admin_count_storage_cleanup() returns integer
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return (select count(*)::integer from public.storage_cleanup);
end $$;

-- ── 보관 정책: 처리가 끝난 문의는 1년 뒤 삭제 (첨부 파일 경로는 정리 대기열로) ──────
create or replace function public.run_retention() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_parties integer; v_reports integer; v_announcements integer; v_inquiries integer;
  v_p record;
begin
  -- 삭제 유예가 끝난 공대
  for v_p in select id, name from public.parties where deletion_scheduled_at <= now() loop
    perform private.write_audit(null, 'party.purged', 'party', v_p.id::text, jsonb_build_object('name', v_p.name), null);
  end loop;
  delete from public.parties where deletion_scheduled_at <= now();
  get diagnostics v_parties = row_count;

  -- 처리 완료 후 1년이 지난 신고 (보관 연장 표시가 없는 것)
  delete from public.platform_reports
   where status in ('RESOLVED', 'DISMISSED') and not retention_hold and resolved_at < now() - interval '1 year';
  get diagnostics v_reports = row_count;

  -- 삭제 후 30일이 지난 공지
  delete from public.announcements where deleted_at < now() - interval '30 days';
  get diagnostics v_announcements = row_count;

  -- 답변 완료·종료 후 1년이 지난 문의
  delete from public.inquiries where resolved_at < now() - interval '1 year';
  get diagnostics v_inquiries = row_count;

  return jsonb_build_object('parties', v_parties, 'reports', v_reports, 'announcements', v_announcements, 'inquiries', v_inquiries);
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text),
  public.list_site_notices(integer, integer), public.get_site_notice(uuid) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.run_retention() from authenticated;
grant execute on function public.run_retention() to service_role;
