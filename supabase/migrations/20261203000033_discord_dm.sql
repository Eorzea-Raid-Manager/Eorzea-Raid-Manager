-- 디스코드 개인 알림(DM). 앱 안 알림이 만들어질 때 연동한 사람에게 봇이 DM으로도 보냅니다.
-- 연동은 디스코드 사용자 ID를 입력하고, 봇이 그 사람에게 보낸 6자리 코드를 앱에 입력해서 확인합니다.

create table public.discord_links (
  user_id          uuid primary key references public.profiles (id) on delete cascade,
  discord_user_id  text not null check (discord_user_id ~ '^[0-9]{17,20}$'),
  code_hash        text,
  code_expires_at  timestamptz,
  code_attempts    smallint not null default 0,
  verified_at      timestamptz,
  enabled          boolean not null default true,
  last_error       text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
-- 같은 디스코드 계정을 두 사람이 확인된 상태로 쓰지 못하게 합니다.
create unique index discord_links_verified_uq on public.discord_links (discord_user_id) where verified_at is not null;

create table public.discord_dm_queue (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references public.profiles (id) on delete cascade,
  discord_user_id text not null,
  kind            text not null,
  content         text not null,
  status          text not null default 'PENDING' check (status in ('PENDING', 'SENT', 'FAILED')),
  attempts        smallint not null default 0,
  next_attempt_at timestamptz not null default now(),
  last_error      text,
  created_at      timestamptz not null default now(),
  sent_at         timestamptz
);
create index discord_dm_queue_pending_idx on public.discord_dm_queue (next_attempt_at) where status = 'PENDING';
create index discord_dm_queue_user_idx on public.discord_dm_queue (user_id, created_at desc);

alter table public.discord_links enable row level security;
alter table public.discord_dm_queue enable row level security;
revoke all on public.discord_links, public.discord_dm_queue from anon, authenticated;
-- 본인 연동 상태만 읽습니다. (코드 해시는 읽을 수 없게 열을 나눠서 허용)
grant select (user_id, discord_user_id, verified_at, enabled, last_error) on public.discord_links to authenticated;
create policy discord_links_select on public.discord_links for select to authenticated using (user_id = auth.uid());

-- ── 연동 ──────────────────────────────────────────────────────────────
-- 코드를 DM으로 보냅니다. 한 사람이 1시간에 3번까지만 요청할 수 있어요.
create function public.request_discord_link(p_discord_id text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_id text := btrim(coalesce(p_discord_id, ''));
  v_code text;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  if v_id !~ '^[0-9]{17,20}$' then raise exception 'invalid discord id' using errcode = '22023'; end if;
  if exists (select 1 from public.discord_links where discord_user_id = v_id and verified_at is not null and user_id <> auth.uid()) then
    raise exception 'discord already linked' using errcode = 'P0001';
  end if;
  if (select count(*) from public.discord_dm_queue
       where user_id = auth.uid() and kind = 'LINK_CODE' and created_at > now() - interval '1 hour') >= 3 then
    raise exception 'too many requests' using errcode = 'P0001';
  end if;

  v_code := lpad((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 1000000)::text, 6, '0');
  insert into public.discord_links (user_id, discord_user_id, code_hash, code_expires_at, code_attempts, verified_at, enabled, last_error)
  values (auth.uid(), v_id, encode(sha256(convert_to(v_code, 'UTF8')), 'hex'), now() + interval '10 minutes', 0, null, true, null)
  on conflict (user_id) do update
    set discord_user_id = excluded.discord_user_id, code_hash = excluded.code_hash, code_expires_at = excluded.code_expires_at,
        code_attempts = 0, verified_at = null, enabled = true, last_error = null, updated_at = now();
  insert into public.discord_dm_queue (user_id, discord_user_id, kind, content)
  values (auth.uid(), v_id, 'LINK_CODE', 'Eorzea Raid Manager 연동 코드: **' || v_code || E'**\n10분 안에 앱에 입력해 주세요. 직접 요청하지 않았다면 무시하셔도 돼요.');
end $$;

-- 맞으면 true. 틀려도 오류를 내면 시도 횟수가 되돌려지므로 false를 돌려줍니다. (5번 틀리면 코드를 폐기)
create function public.confirm_discord_link(p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare l public.discord_links;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select * into l from public.discord_links where user_id = auth.uid() for update;
  if not found or l.code_hash is null or l.code_expires_at < now() or l.code_attempts >= 5 then return false; end if;
  if l.code_hash <> encode(sha256(convert_to(btrim(coalesce(p_code, '')), 'UTF8')), 'hex') then
    update public.discord_links set code_attempts = code_attempts + 1 where user_id = auth.uid();
    return false;
  end if;
  if exists (select 1 from public.discord_links where discord_user_id = l.discord_user_id and verified_at is not null and user_id <> auth.uid()) then
    return false;
  end if;
  update public.discord_links set verified_at = now(), code_hash = null, code_expires_at = null, code_attempts = 0,
         enabled = true, last_error = null, updated_at = now() where user_id = auth.uid();
  insert into public.discord_dm_queue (user_id, discord_user_id, kind, content)
  values (auth.uid(), l.discord_user_id, 'LINKED', '디스코드 알림이 연동됐어요. 앱에서 받는 알림이 이 대화로도 와요.');
  return true;
end $$;

create function public.set_discord_dm_enabled(p_enabled boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  update public.discord_links set enabled = p_enabled, last_error = case when p_enabled then null else last_error end, updated_at = now()
   where user_id = auth.uid() and verified_at is not null;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
end $$;

create function public.unlink_discord() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  delete from public.discord_links where user_id = auth.uid();
  delete from public.discord_dm_queue where user_id = auth.uid() and status = 'PENDING';
end $$;

-- ── 앱 안 알림이 만들어지면 연동한 사람에게 DM도 대기열에 넣습니다 ─────────
create function private.notify_discord_dm() returns trigger
language plpgsql security definer set search_path = '' as $$
declare l public.discord_links;
begin
  select * into l from public.discord_links where user_id = new.user_id and verified_at is not null and enabled;
  if not found then return new; end if;
  -- 한꺼번에 쌓이면 더 넣지 않습니다.
  if (select count(*) from public.discord_dm_queue where user_id = new.user_id and status = 'PENDING') >= 30 then return new; end if;
  insert into public.discord_dm_queue (user_id, discord_user_id, kind, content)
  values (new.user_id, l.discord_user_id, new.kind,
          left('**' || new.title || '**' || case when new.body is not null then E'\n' || new.body else '' end
               || case when new.link is not null then E'\nhttps://www.eorzearaid.com' || new.link else '' end, 1900));
  return new;
end $$;

create trigger notifications_discord_dm after insert on public.notifications
  for each row execute function private.notify_discord_dm();

-- ── 전송기(Edge Function)용: service_role 전용 ───────────────────────────
create function public.dispatch_claim_dm(p_limit integer default 20)
returns table (id uuid, discord_user_id text, content text)
language plpgsql security definer set search_path = '' as $$
begin
  return query
  with picked as (
    select q.id from public.discord_dm_queue q
     where q.status = 'PENDING' and q.next_attempt_at <= now()
     order by q.created_at limit least(greatest(p_limit, 1), 50) for update skip locked)
  update public.discord_dm_queue q set next_attempt_at = now() + interval '2 minutes'
    from picked where q.id = picked.id
  returning q.id, q.discord_user_id, q.content;
end $$;

-- p_permanent: 더 시도해도 소용없는 실패(DM 차단, 없는 사용자 등). 연동을 꺼 두고 이유를 남깁니다.
create function public.dispatch_report_dm(p_id uuid, p_ok boolean, p_error text default null, p_permanent boolean default false) returns void
language plpgsql security definer set search_path = '' as $$
declare q public.discord_dm_queue;
begin
  select * into q from public.discord_dm_queue where id = p_id;
  if not found then return; end if;
  if p_ok then
    update public.discord_dm_queue
       set status = 'SENT', sent_at = now(), last_error = null, attempts = attempts + 1,
           content = case when kind = 'LINK_CODE' then '(삭제됨)' else content end
     where id = p_id;
  elsif p_permanent then
    update public.discord_dm_queue set status = 'FAILED', attempts = attempts + 1, last_error = left(p_error, 300) where id = p_id;
    update public.discord_links set enabled = false, updated_at = now(),
           last_error = '디스코드로 메시지를 보내지 못했어요. 봇과 같은 서버에 있는지, 서버 멤버의 DM을 허용했는지 확인해 주세요.'
     where user_id = q.user_id and discord_user_id = q.discord_user_id;
    update public.discord_dm_queue set status = 'FAILED', last_error = 'link disabled' where user_id = q.user_id and status = 'PENDING' and id <> p_id;
  else
    update public.discord_dm_queue
       set attempts = attempts + 1, last_error = left(p_error, 300),
           status = case when attempts + 1 >= 5 then 'FAILED' else 'PENDING' end,
           next_attempt_at = now() + make_interval(mins => (attempts + 1) * (attempts + 1))
     where id = p_id;
  end if;
end $$;

-- ── 보관 기간: DM 대기열 기록은 7일 뒤 삭제 ───────────────────────────────
create or replace function public.run_retention() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_parties integer; v_reports integer; v_announcements integer; v_inquiries integer; v_unverified integer; v_dm integer;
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

  -- 가입 3일이 지나도 메일 인증도 로그인도 한 적 없는 계정 (운영자와 정지된 계정은 제외)
  delete from auth.users u
   using public.profiles p
   where p.id = u.id and p.created_at < now() - interval '3 days'
     and u.email_confirmed_at is null and u.last_sign_in_at is null
     and (u.banned_until is null or u.banned_until <= now())
     and not exists (select 1 from public.platform_admins a where a.user_id = u.id);
  get diagnostics v_unverified = row_count;

  -- 7일이 지난 디스코드 DM 전송 기록
  delete from public.discord_dm_queue where created_at < now() - interval '7 days';
  get diagnostics v_dm = row_count;

  return jsonb_build_object('parties', v_parties, 'reports', v_reports, 'announcements', v_announcements,
                            'inquiries', v_inquiries, 'unverified', v_unverified, 'discord_dm', v_dm);
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text),
  public.list_site_notices(integer, integer), public.get_site_notice(uuid) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.dispatch_claim_dm(integer),
  public.dispatch_report_dm(uuid, boolean, text, boolean), public.run_retention() from authenticated;
grant execute on function public.run_retention(), public.dispatch_claim_dm(integer),
  public.dispatch_report_dm(uuid, boolean, text, boolean) to service_role;
