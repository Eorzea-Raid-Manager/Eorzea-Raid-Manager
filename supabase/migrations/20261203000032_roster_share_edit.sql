-- 로스터 공유 링크에 '편집 링크'를 더합니다.
-- 편집 링크는 로그인한 사람이면 공대원이 아니어도 그 일정의 편성을 바꿀 수 있고,
-- 누가 바꿨는지 일정 변경 이력과 공대 변경 기록에 남습니다.

alter table public.roster_shares add column can_edit boolean not null default false;

-- 인자가 늘어 옛 함수를 지우고 다시 만듭니다. (새 인자는 기본값이 있어 기존 호출도 그대로 됩니다)
drop function if exists public.create_roster_share(uuid, integer);
create function public.create_roster_share(p_schedule uuid, p_hours integer default 168, p_edit boolean default false) returns text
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
   where schedule_id = p_schedule and can_edit = p_edit and revoked_at is null and expires_at > now()
   order by created_at desc limit 1;
  if v_token is not null then return v_token; end if;

  insert into public.roster_shares (party_id, schedule_id, expires_at, created_by, can_edit)
  values (v_party, p_schedule, now() + make_interval(hours => p_hours), auth.uid(), p_edit)
  returning token into v_token;
  perform private.write_audit(v_party, case when p_edit then 'roster.share_edit' else 'roster.share' end,
                              'schedule', p_schedule::text, null, jsonb_build_object('hours', p_hours));
  return v_token;
end $$;

-- p_edit이 null이면 보기·편집 링크를 모두 닫고, true/false면 해당 종류만 닫습니다.
drop function if exists public.revoke_roster_share(uuid);
create function public.revoke_roster_share(p_schedule uuid, p_edit boolean default null) returns void
language plpgsql security definer set search_path = '' as $$
declare v_party uuid;
begin
  select party_id into v_party from public.schedules where id = p_schedule;
  if not found then raise exception 'schedule not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_party, 'ROSTER_EDIT');
  update public.roster_shares set revoked_at = now()
   where schedule_id = p_schedule and revoked_at is null and (p_edit is null or can_edit = p_edit);
end $$;

-- 로그인 없이 호출할 수 있습니다. 편집 링크이고 로그인한 경우에만 공대원 목록과 자리별 공대원 id를 함께 줍니다.
create or replace function public.get_shared_roster(p_token text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_share public.roster_shares;
  v_result jsonb;
  v_edit boolean;
begin
  select * into v_share from public.roster_shares
   where token = p_token and revoked_at is null and expires_at > now();
  if not found then raise exception 'share not found' using errcode = 'P0002'; end if;
  v_edit := v_share.can_edit and auth.uid() is not null;

  select jsonb_build_object(
    'party_name', p.name,
    'title', s.title,
    'content_type', s.content_type,
    'start_at', s.start_at,
    'end_at', s.end_at,
    'cancelled', s.is_cancelled,
    'expires_at', v_share.expires_at,
    'can_edit', v_share.can_edit,
    'editable', v_edit and not s.is_cancelled and p.archived_at is null,
    'members', case when v_edit then coalesce((
      select jsonb_agg(jsonb_build_object('user_id', m.user_id, 'nickname', pr.nickname) order by pr.nickname)
        from public.party_members m join public.profiles pr on pr.id = m.user_id
       where m.party_id = s.party_id), '[]'::jsonb) else '[]'::jsonb end,
    'assignments', coalesce((
      select jsonb_agg(jsonb_build_object(
               'position', rp.code, 'label', rp.label_ko, 'kind', rp.kind,
               'name', coalesce(a.substitute_name, pr.nickname),
               'member_user_id', case when v_edit then a.member_user_id end,
               'substitute_name', case when v_edit then a.substitute_name end,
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

-- 편집 링크로 로스터를 저장합니다. 로그인한 사람만 할 수 있고, 한 링크당 1시간에 60번까지입니다.
create function public.save_shared_roster(p_token text, p_items jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_share public.roster_shares;
  s public.schedules;
  v_nick text;
  v_n integer;
begin
  if auth.uid() is null then raise exception 'forbidden' using errcode = '42501'; end if;
  select * into v_share from public.roster_shares
   where token = p_token and can_edit and revoked_at is null and expires_at > now();
  if not found then raise exception 'share not found' using errcode = 'P0002'; end if;
  select * into s from public.schedules where id = v_share.schedule_id;
  if s.is_cancelled or exists (select 1 from public.parties where id = s.party_id and archived_at is not null) then
    raise exception 'schedule closed' using errcode = 'P0001';
  end if;
  if (select count(*) from public.schedule_history
       where schedule_id = s.id and action = 'roster.save_shared' and created_at > now() - interval '1 hour'
         and detail ->> 'share' = v_share.id::text) >= 60 then
    raise exception 'too many edits' using errcode = 'P0001';
  end if;

  select nickname into v_nick from public.profiles where id = auth.uid();
  v_n := private.replace_roster(s.id, s.party_id, p_items);
  perform private.log_schedule(s.id, s.party_id, 'roster.save_shared',
    jsonb_build_object('share', v_share.id, 'editor', coalesce(v_nick, '알 수 없음'), 'count', v_n));
  perform private.write_audit(s.party_id, 'roster.save_shared', 'schedule', s.id::text, null,
    jsonb_build_object('editor', coalesce(v_nick, '알 수 없음')));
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
