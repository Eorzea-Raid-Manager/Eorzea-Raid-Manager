-- 분배 기록에 아이템 아이콘 번호를 더합니다. (아이템 이름 자동완성에서 고른 아이템의 아이콘)
-- 이미지는 저장하지 않고 번호만 둡니다. 화면에서 번호로 아이콘 주소를 만들어 불러옵니다.

alter table public.loot_records add column item_icon integer check (item_icon between 1 and 999999);

-- 인자가 늘어 옛 함수를 지우고 다시 만듭니다. (새 인자는 기본값이 있어 기존 호출도 그대로 됩니다)
drop function if exists public.save_loot(uuid, uuid, uuid, smallint, text, text, uuid, date, text, text, text);
create function public.save_loot(
  p_party uuid, p_id uuid, p_progress uuid, p_floor smallint, p_item text, p_slot text,
  p_recipient uuid, p_date date, p_note text default null,
  p_via text default 'DROP', p_job text default null, p_icon integer default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_nick text;
  v_item text := btrim(coalesce(p_item, ''));
begin
  perform private.assert_can(p_party, 'RAID_EDIT');
  if char_length(v_item) < 1 then raise exception 'item required' using errcode = '22023'; end if;
  if p_icon is not null and p_icon not between 1 and 999999 then raise exception 'invalid icon' using errcode = '22023'; end if;
  if p_via not in ('DROP', 'PURCHASE', 'EXCHANGE', 'OTHER') then raise exception 'invalid via' using errcode = '22023'; end if;
  if p_job is not null and not exists (select 1 from public.jobs where code = p_job) then
    raise exception 'invalid job' using errcode = '22023';
  end if;
  select pr.nickname into v_nick from public.party_members m join public.profiles pr on pr.id = m.user_id
   where m.party_id = p_party and m.user_id = p_recipient;
  if v_nick is null then raise exception 'new owner must be a member' using errcode = 'P0002'; end if;
  if p_progress is not null and not exists (select 1 from public.raid_progress where id = p_progress and party_id = p_party) then
    raise exception 'not found' using errcode = 'P0002';
  end if;
  if p_date > (now() at time zone 'Asia/Seoul')::date + 1 then raise exception 'date in the future' using errcode = '22023'; end if;

  if v_id is null then
    insert into public.loot_records (party_id, raid_progress_id, floor, item_name, slot, recipient_user_id, recipient_name,
                                     obtained_on, note, created_by, acquired_via, job_code, item_icon)
    values (p_party, p_progress, p_floor, v_item, p_slot, p_recipient, v_nick, p_date, nullif(btrim(p_note), ''), auth.uid(), p_via, p_job, p_icon)
    returning id into v_id;
  else
    update public.loot_records set raid_progress_id = p_progress, floor = p_floor, item_name = v_item, slot = p_slot,
           recipient_user_id = p_recipient, recipient_name = v_nick, obtained_on = p_date, note = nullif(btrim(p_note), ''),
           acquired_via = p_via, job_code = p_job, item_icon = p_icon
     where id = v_id and party_id = p_party;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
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
