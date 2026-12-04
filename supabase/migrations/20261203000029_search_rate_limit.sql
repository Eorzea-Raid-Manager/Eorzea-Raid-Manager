-- 공개 공대 검색 요청 횟수 제한: 한 사람이 1분에 20번, 하루에 300번까지

create table if not exists public.search_hits (
  id      bigint generated always as identity primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  at      timestamptz not null default now()
);
create index if not exists search_hits_user_at_idx on public.search_hits (user_id, at desc);
alter table public.search_hits enable row level security;
revoke all on public.search_hits from anon, authenticated;

-- 검색 함수가 기록을 남기므로 stable이 아니라 volatile입니다. 반환 열과 인자는 그대로입니다.
create or replace function public.search_public_parties(
  p_jobs text[] default '{}', p_slots text[] default '{}', p_open_only boolean default true,
  p_limit integer default 20, p_offset integer default 0
) returns table (
  id uuid, name text, intro text, type public.party_type, recruit_status public.recruit_status,
  recruiting_jobs text[], active_slots text[], regular_schedule_note text,
  member_count integer, max_members smallint, is_member boolean, has_pending boolean)
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;

  -- 하루가 지난 내 기록은 지웁니다.
  delete from public.search_hits h where h.user_id = v_uid and h.at < now() - interval '1 day';
  if (select count(*) from public.search_hits h where h.user_id = v_uid and h.at > now() - interval '1 minute') >= 20
     or (select count(*) from public.search_hits h where h.user_id = v_uid) >= 300 then
    raise exception 'too many searches' using errcode = 'P0001';
  end if;
  insert into public.search_hits (user_id) values (v_uid);

  return query
  select p.id, p.name, left(p.intro, 200), p.type, p.recruit_status, p.recruiting_jobs, p.active_slots,
         p.regular_schedule_note,
         (select count(*)::integer from public.party_members m where m.party_id = p.id),
         p.max_members,
         exists (select 1 from public.party_members m where m.party_id = p.id and m.user_id = v_uid),
         exists (select 1 from public.party_join_requests r
                  where r.party_id = p.id and r.user_id = v_uid and r.status = 'PENDING')
    from public.parties p
   where p.is_public and p.archived_at is null
     and (not p_open_only or p.recruit_status = 'OPEN')
     and (coalesce(cardinality(p_jobs), 0) = 0 or p.recruiting_jobs && p_jobs)
     and (coalesce(cardinality(p_slots), 0) = 0 or p.active_slots && p_slots)
   order by (p.recruit_status = 'OPEN') desc,
            (select count(*) from public.party_members m where m.party_id = p.id) desc, p.created_at desc
   limit least(greatest(p_limit, 1), 50) offset greatest(p_offset, 0);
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
