-- 서비스 공지사항: 플랫폼 관리자만 쓰고, 누구나(로그인 전 포함) 읽습니다.
-- 테이블은 직접 읽고 쓸 수 없고(RLS 켜고 정책 없음), 모든 접근은 함수로만 합니다.

create table if not exists public.site_notices (
  id           uuid primary key default gen_random_uuid(),
  category     text not null default 'NOTICE' check (category in ('NOTICE', 'MAINTENANCE', 'UPDATE')),
  title        text not null check (char_length(title) between 1 and 100),
  body         text not null check (char_length(body) between 1 and 5000),
  is_pinned    boolean not null default false,
  is_published boolean not null default true,
  created_by   uuid references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
alter table public.site_notices enable row level security;
revoke all on public.site_notices from anon, authenticated;
create index if not exists site_notices_list_idx on public.site_notices (is_published, is_pinned desc, created_at desc);

-- 목록: 공개된 공지만. 고정 공지가 먼저, 그다음 최신순. 본문은 앞부분만 줍니다.
create or replace function public.list_site_notices(p_limit integer default 20, p_offset integer default 0)
returns table (id uuid, category text, title text, excerpt text, is_pinned boolean, created_at timestamptz, total_count bigint)
language sql stable security definer set search_path = '' as $$
  select n.id, n.category, n.title, left(n.body, 140), n.is_pinned, n.created_at, count(*) over ()
    from public.site_notices n
   where n.is_published
   order by n.is_pinned desc, n.created_at desc, n.id
   limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0)
$$;

-- 한 건 읽기 (공개된 것만)
create or replace function public.get_site_notice(p_id uuid)
returns table (id uuid, category text, title text, body text, is_pinned boolean, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select n.id, n.category, n.title, n.body, n.is_pinned, n.created_at, n.updated_at
    from public.site_notices n
   where n.id = p_id and n.is_published
$$;

-- 관리자용 목록: 숨긴 공지와 본문 전체 포함
create or replace function public.admin_list_site_notices(p_limit integer default 50, p_offset integer default 0)
returns table (id uuid, category text, title text, body text, is_pinned boolean, is_published boolean,
               created_at timestamptz, updated_at timestamptz, total_count bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  return query
  select n.id, n.category, n.title, n.body, n.is_pinned, n.is_published, n.created_at, n.updated_at, count(*) over ()
    from public.site_notices n
   order by n.is_pinned desc, n.created_at desc, n.id
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

-- 관리자용 저장: p_id가 없으면 새로 만들고, 있으면 고칩니다.
create or replace function public.admin_save_site_notice(
  p_id uuid, p_category text, p_title text, p_body text, p_pinned boolean, p_published boolean)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_title text := btrim(coalesce(p_title, ''));
  v_body  text := btrim(coalesce(p_body, ''));
  v_id    uuid;
begin
  perform private.require_platform_admin();
  if p_category is null or p_category not in ('NOTICE', 'MAINTENANCE', 'UPDATE') then
    raise exception 'invalid category' using errcode = '22023';
  end if;
  if char_length(v_title) not between 1 and 100 then raise exception 'invalid title' using errcode = '22023'; end if;
  if char_length(v_body) not between 1 and 5000 then raise exception 'invalid body' using errcode = '22023'; end if;

  if p_id is null then
    insert into public.site_notices (category, title, body, is_pinned, is_published, created_by)
    values (p_category, v_title, v_body, coalesce(p_pinned, false), coalesce(p_published, true), auth.uid())
    returning id into v_id;
  else
    update public.site_notices
       set category = p_category, title = v_title, body = v_body,
           is_pinned = coalesce(p_pinned, false), is_published = coalesce(p_published, true), updated_at = now()
     where id = p_id
    returning id into v_id;
    if v_id is null then raise exception 'notice not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

create or replace function public.admin_delete_site_notice(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform private.require_platform_admin();
  delete from public.site_notices where id = p_id;
  if not found then raise exception 'notice not found' using errcode = 'P0002'; end if;
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text),
  public.list_site_notices(integer, integer), public.get_site_notice(uuid) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.run_retention() from authenticated;
