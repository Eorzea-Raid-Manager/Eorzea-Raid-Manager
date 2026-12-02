-- 알림 종류별 끄기. 끈 종류는 앱 안 알림이 아예 만들어지지 않습니다. (가입 관련 JOIN_* 알림은 끌 수 없어요.)
-- 프로필에 넣으면 같은 공대원에게 보이므로 본인만 읽는 별도 테이블에 둡니다.

create table if not exists public.notification_prefs (
  user_id     uuid primary key references public.profiles(id) on delete cascade,
  muted_kinds text[] not null default '{}',
  updated_at  timestamptz not null default now()
);
alter table public.notification_prefs enable row level security;
grant select on public.notification_prefs to authenticated;
drop policy if exists notification_prefs_select on public.notification_prefs;
create policy notification_prefs_select on public.notification_prefs for select to authenticated using (user_id = auth.uid());

create or replace function private.skip_muted_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.notification_prefs p where p.user_id = new.user_id and new.kind = any (p.muted_kinds)) then
    return null;
  end if;
  return new;
end $$;

drop trigger if exists notifications_skip_muted on public.notifications;
create trigger notifications_skip_muted before insert on public.notifications
  for each row execute function private.skip_muted_notification();

create or replace function public.set_muted_notifications(p_kinds text[]) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_kinds text[];
  v_allowed constant text[] := array['SCHEDULE_NEW', 'SCHEDULE_CANCELLED', 'ANNOUNCEMENT', 'RAID_CLEAR',
                                     'ATTENDANCE_REMINDER', 'SCHEDULE_SOON', 'POLL_NEW'];
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;
  select coalesce(array_agg(distinct k order by k), '{}') into v_kinds from unnest(coalesce(p_kinds, '{}')) k;
  if exists (select 1 from unnest(v_kinds) k where k <> all (v_allowed)) then
    raise exception 'invalid kind' using errcode = '22023';
  end if;
  insert into public.notification_prefs (user_id, muted_kinds) values (auth.uid(), v_kinds)
  on conflict (user_id) do update set muted_kinds = excluded.muted_kinds, updated_at = now();
end $$;

revoke execute on all functions in schema private from public, anon;
revoke execute on all functions in schema public from public;
grant execute on all functions in schema public to authenticated;
grant execute on function public.email_available(text), public.get_shared_roster(text),
  public.invite_og(text), public.get_calendar_feed(text) to anon;
revoke execute on function public.dispatch_run_reminders(), public.dispatch_claim(integer),
  public.dispatch_report(uuid, boolean, text), public.run_retention() from authenticated;
