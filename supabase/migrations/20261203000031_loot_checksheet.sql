-- 장비 분배 체크시트: 획득 방식, 받는 직업, 지급 체크(누가·언제)를 분배 기록에 더합니다.

alter table public.loot_records
  add column acquired_via text not null default 'DROP' check (acquired_via in ('DROP', 'PURCHASE', 'EXCHANGE', 'OTHER')),
  add column job_code     text references public.jobs (code) on delete set null,
  add column delivered_at timestamptz,
  add column delivered_by uuid references public.profiles (id) on delete set null;

-- 이미 쌓인 기록은 지급까지 끝난 것으로 봅니다. (새로 생기는 기록만 '대기'로 시작)
update public.loot_records set delivered_at = created_at where delivered_at is null;

-- 인자가 늘어서 옛 함수를 지우고 다시 만듭니다. 새 인자는 모두 기본값이 있어 기존 호출도 그대로 됩니다.
drop function if exists public.save_loot(uuid, uuid, uuid, smallint, text, text, uuid, date, text);
create function public.save_loot(
  p_party uuid, p_id uuid, p_progress uuid, p_floor smallint, p_item text, p_slot text,
  p_recipient uuid, p_date date, p_note text default null,
  p_via text default 'DROP', p_job text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid := p_id;
  v_nick text;
  v_item text := btrim(coalesce(p_item, ''));
begin
  perform private.assert_can(p_party, 'RAID_EDIT');
  if char_length(v_item) < 1 then raise exception 'item required' using errcode = '22023'; end if;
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
                                     obtained_on, note, created_by, acquired_via, job_code)
    values (p_party, p_progress, p_floor, v_item, p_slot, p_recipient, v_nick, p_date, nullif(btrim(p_note), ''), auth.uid(), p_via, p_job)
    returning id into v_id;
  else
    update public.loot_records set raid_progress_id = p_progress, floor = p_floor, item_name = v_item, slot = p_slot,
           recipient_user_id = p_recipient, recipient_name = v_nick, obtained_on = p_date, note = nullif(btrim(p_note), ''),
           acquired_via = p_via, job_code = p_job
     where id = v_id and party_id = p_party;
    if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  end if;
  return v_id;
end $$;

-- 지급 체크 / 해제. 누가 언제 했는지 기록에 남고, 공대장 변경 기록에도 남습니다.
create function public.set_loot_delivered(p_id uuid, p_delivered boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_rec public.loot_records;
begin
  select * into v_rec from public.loot_records where id = p_id;
  if not found then raise exception 'not found' using errcode = 'P0002'; end if;
  perform private.assert_can(v_rec.party_id, 'RAID_EDIT');
  if (v_rec.delivered_at is not null) = p_delivered then return; end if;
  update public.loot_records
     set delivered_at = case when p_delivered then now() end,
         delivered_by = case when p_delivered then auth.uid() end
   where id = p_id;
  perform private.write_audit(v_rec.party_id,
    case when p_delivered then 'loot.deliver' else 'loot.undeliver' end,
    'loot', p_id::text, null, jsonb_build_object('item', v_rec.item_name));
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
