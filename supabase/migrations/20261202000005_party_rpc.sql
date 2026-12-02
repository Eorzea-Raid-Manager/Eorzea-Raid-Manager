-- Phase 1: 공대·초대·가입·권한 RPC
-- 여러 테이블을 한 번에 바꾸는 작업은 모두 여기서 원자적으로 처리합니다.
-- 모든 함수는 security definer 이며 auth.uid() 기준으로 직접 권한을 검사합니다.

create function public.create_party(
  p_name text,
  p_intro text default null,
  p_type public.party_type default 'OTHER',
  p_max_members smallint default 8,
  p_is_public boolean default false,
  p_discord_invite_url text default null,
  p_recruiting_jobs text[] default '{}',
  p_active_slots text[] default '{}',
  p_regular_schedule_note text default null
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_id uuid;
  v_owned integer;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;

  select count(*) into v_owned from public.party_members where user_id = v_uid and role = 'OWNER';
  if v_owned >= 10 then
    raise exception 'owned party limit reached' using errcode = 'P0001';
  end if;

  insert into public.parties (name, intro, type, max_members, is_public, discord_invite_url,
                              recruiting_jobs, active_slots, regular_schedule_note, created_by)
  values (p_name, p_intro, p_type, p_max_members, p_is_public, p_discord_invite_url,
          p_recruiting_jobs, p_active_slots, p_regular_schedule_note, v_uid)
  returning id into v_id;

  insert into public.party_members (party_id, user_id, role) values (v_id, v_uid, 'OWNER');

  -- SUB_LEADER 기본 허용 기능
  insert into public.party_permissions (party_id, feature_key, granted, updated_by)
  select v_id, k, k in ('SCHEDULE_EDIT', 'ROSTER_EDIT', 'ATTENDANCE_MANAGE', 'MEMBER_MANAGE'), v_uid
  from unnest(array['SCHEDULE_EDIT', 'ROSTER_EDIT', 'RAID_EDIT', 'ANNOUNCE',
                    'MEMBER_MANAGE', 'ATTENDANCE_MANAGE', 'DISCORD_NOTIFY']) as k;

  perform private.write_audit(v_id, 'party.create', 'party', v_id::text, null,
                              jsonb_build_object('name', p_name));
  return v_id;
end $$;

-- 공대 보관 (공대장만). 보관된 공대는 설정 수정과 신규 가입이 막힙니다.
create function public.archive_party(p_party uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_party_owner(p_party) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.parties set archived_at = now() where id = p_party and archived_at is null;
  perform private.write_audit(p_party, 'party.archive', 'party', p_party::text, null, null);
end $$;

-- 초대 링크 생성: 만료 1~720시간, 사용 횟수 제한은 선택
create function public.create_invite(
  p_party uuid, p_expires_hours integer default 72, p_max_uses integer default null
) returns public.party_invites
language plpgsql security definer set search_path = '' as $$
declare
  v_row public.party_invites;
begin
  if not private.has_party_permission(p_party, 'MEMBER_MANAGE') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_expires_hours is null or p_expires_hours not between 1 and 720 then
    raise exception 'expires_hours must be between 1 and 720' using errcode = '22023';
  end if;
  if p_max_uses is not null and p_max_uses not between 1 and 100 then
    raise exception 'max_uses must be between 1 and 100' using errcode = '22023';
  end if;
  if exists (select 1 from public.parties where id = p_party and archived_at is not null) then
    raise exception 'party is archived' using errcode = 'P0001';
  end if;

  insert into public.party_invites (party_id, created_by, expires_at, max_uses)
  values (p_party, auth.uid(), now() + make_interval(hours => p_expires_hours), p_max_uses)
  returning * into v_row;

  perform private.write_audit(p_party, 'invite.create', 'invite', v_row.id::text, null,
                              jsonb_build_object('expires_at', v_row.expires_at, 'max_uses', p_max_uses));
  return v_row;
end $$;

create function public.revoke_invite(p_invite uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_party uuid;
begin
  select party_id into v_party from public.party_invites where id = p_invite;
  if v_party is null or not private.has_party_permission(v_party, 'MEMBER_MANAGE') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.party_invites set revoked_at = now() where id = p_invite and revoked_at is null;
  perform private.write_audit(v_party, 'invite.revoke', 'invite', p_invite::text, null, null);
end $$;

-- 초대 링크 미리보기: 로그인 사용자가 가입 신청 전에 공대 소개를 볼 수 있게 합니다.
-- 디스코드 링크와 공대원 정보는 노출하지 않습니다.
create function public.preview_invite(p_token text)
returns table (
  party_id uuid, name text, intro text, type public.party_type,
  member_count integer, max_members smallint, valid boolean, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_inv public.party_invites;
  v_party public.parties;
  v_count integer;
  v_reason text;
begin
  if auth.uid() is null then raise exception 'not authenticated' using errcode = '28000'; end if;

  select * into v_inv from public.party_invites where token = p_token;
  if not found then
    return query select null::uuid, null::text, null::text, null::public.party_type,
                        null::integer, null::smallint, false, 'NOT_FOUND'::text;
    return;
  end if;

  select * into v_party from public.parties where id = v_inv.party_id;
  -- 반환 컬럼(party_id 등)과 이름이 겹치므로 테이블 별칭으로 구분합니다.
  select count(*) into v_count from public.party_members pm where pm.party_id = v_inv.party_id;

  v_reason := case
    when v_inv.revoked_at is not null then 'REVOKED'
    when v_inv.expires_at <= now() then 'EXPIRED'
    when v_inv.max_uses is not null and v_inv.used_count >= v_inv.max_uses then 'USED_UP'
    when v_party.archived_at is not null then 'ARCHIVED'
    when v_party.recruit_status <> 'OPEN' then 'RECRUIT_CLOSED'
    when v_count >= v_party.max_members then 'FULL'
    else null end;

  return query select v_party.id, v_party.name, left(v_party.intro, 300), v_party.type,
                      v_count, v_party.max_members, v_reason is null, v_reason;
end $$;

-- 가입 신청 (초대 링크 필요)
create function public.request_join(p_token text, p_message text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_inv public.party_invites;
  v_party public.parties;
  v_count integer;
  v_id uuid;
begin
  if v_uid is null then raise exception 'not authenticated' using errcode = '28000'; end if;

  select * into v_inv from public.party_invites where token = p_token for update;
  if not found then raise exception 'invite not found' using errcode = 'P0002'; end if;
  if v_inv.revoked_at is not null then raise exception 'invite revoked' using errcode = 'P0001'; end if;
  if v_inv.expires_at <= now() then raise exception 'invite expired' using errcode = 'P0001'; end if;
  if v_inv.max_uses is not null and v_inv.used_count >= v_inv.max_uses then
    raise exception 'invite used up' using errcode = 'P0001';
  end if;

  select * into v_party from public.parties where id = v_inv.party_id;
  if v_party.archived_at is not null then raise exception 'party archived' using errcode = 'P0001'; end if;
  if v_party.recruit_status <> 'OPEN' then raise exception 'recruitment closed' using errcode = 'P0001'; end if;

  if exists (select 1 from public.party_members where party_id = v_party.id and user_id = v_uid) then
    raise exception 'already a member' using errcode = 'P0001';
  end if;
  select count(*) into v_count from public.party_members where party_id = v_party.id;
  if v_count >= v_party.max_members then raise exception 'party is full' using errcode = 'P0001'; end if;

  insert into public.party_join_requests (party_id, user_id, invite_id, message)
  values (v_party.id, v_uid, v_inv.id, p_message)
  returning id into v_id;   -- 이미 대기 중인 신청이 있으면 유니크 인덱스 위반(23505)

  update public.party_invites set used_count = used_count + 1 where id = v_inv.id;
  perform private.write_audit(v_party.id, 'join.request', 'join_request', v_id::text, null, null);
  return v_id;
end $$;

-- 신청 취소 (본인)
create function public.cancel_join_request(p_request uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.party_join_requests
     set status = 'CANCELLED', decided_at = now()
   where id = p_request and user_id = auth.uid() and status = 'PENDING';
  if not found then raise exception 'request not found' using errcode = 'P0002'; end if;
end $$;

-- 가입 승인·거절
create function public.decide_join_request(p_request uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_req public.party_join_requests;
begin
  select * into v_req from public.party_join_requests where id = p_request for update;
  if not found then raise exception 'request not found' using errcode = 'P0002'; end if;
  if not private.has_party_permission(v_req.party_id, 'MEMBER_MANAGE') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_req.status <> 'PENDING' then raise exception 'request already decided' using errcode = 'P0001'; end if;

  if p_approve then
    insert into public.party_members (party_id, user_id, role) values (v_req.party_id, v_req.user_id, 'MEMBER');
  end if;

  update public.party_join_requests
     set status = case when p_approve then 'APPROVED'::public.join_request_status
                       else 'REJECTED'::public.join_request_status end,
         decided_by = auth.uid(), decided_at = now()
   where id = p_request;

  perform private.write_audit(v_req.party_id,
    case when p_approve then 'join.approve' else 'join.reject' end,
    'join_request', p_request::text, null, jsonb_build_object('user_id', v_req.user_id));
end $$;

-- 공대원 추방: 공대장은 누구나(본인 제외), SUB_LEADER는 일반 공대원만
create function public.remove_member(p_party uuid, p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_target public.party_role;
begin
  if not private.has_party_permission(p_party, 'MEMBER_MANAGE') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user = auth.uid() then raise exception 'use leave_party' using errcode = 'P0001'; end if;

  select role into v_target from public.party_members where party_id = p_party and user_id = p_user;
  if v_target is null then raise exception 'member not found' using errcode = 'P0002'; end if;
  if v_target = 'OWNER' then raise exception 'cannot remove owner' using errcode = '42501'; end if;
  if v_target = 'SUB_LEADER' and not private.is_party_owner(p_party) then
    raise exception 'only owner can remove a sub leader' using errcode = '42501';
  end if;

  delete from public.party_members where party_id = p_party and user_id = p_user;
  perform private.write_audit(p_party, 'member.remove', 'member', p_user::text,
                              jsonb_build_object('role', v_target), null);
end $$;

-- 탈퇴 (공대장은 먼저 위임해야 함)
create function public.leave_party(p_party uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_role public.party_role;
begin
  v_role := private.party_role_of(p_party);
  if v_role is null then raise exception 'not a member' using errcode = 'P0002'; end if;
  if v_role = 'OWNER' then
    raise exception 'owner must transfer ownership before leaving' using errcode = 'P0001';
  end if;
  delete from public.party_members where party_id = p_party and user_id = auth.uid();
  perform private.write_audit(p_party, 'member.leave', 'member', auth.uid()::text, null, null);
end $$;

-- 역할 변경 (공대장 전용, OWNER 지정은 transfer_ownership 사용)
create function public.set_member_role(p_party uuid, p_user uuid, p_role public.party_role) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_old public.party_role;
begin
  if not private.is_party_owner(p_party) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_role = 'OWNER' then raise exception 'use transfer_ownership' using errcode = 'P0001'; end if;
  select role into v_old from public.party_members where party_id = p_party and user_id = p_user;
  if v_old is null then raise exception 'member not found' using errcode = 'P0002'; end if;
  if v_old = 'OWNER' then raise exception 'cannot change owner role' using errcode = '42501'; end if;

  update public.party_members set role = p_role where party_id = p_party and user_id = p_user;
  perform private.write_audit(p_party, 'member.role', 'member', p_user::text,
                              jsonb_build_object('role', v_old), jsonb_build_object('role', p_role));
end $$;

-- 공대장 위임: 기존 공대장은 SUB_LEADER가 됩니다. (한 트랜잭션, 공대장은 항상 1명)
create function public.transfer_ownership(p_party uuid, p_new_owner uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_party_owner(p_party) then raise exception 'forbidden' using errcode = '42501'; end if;
  if p_new_owner = auth.uid() then raise exception 'already owner' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.party_members where party_id = p_party and user_id = p_new_owner) then
    raise exception 'new owner must be a member' using errcode = 'P0002';
  end if;

  update public.party_members set role = 'SUB_LEADER' where party_id = p_party and user_id = auth.uid();
  update public.party_members set role = 'OWNER' where party_id = p_party and user_id = p_new_owner;

  perform private.write_audit(p_party, 'party.transfer', 'party', p_party::text,
                              jsonb_build_object('owner', auth.uid()), jsonb_build_object('owner', p_new_owner));
end $$;

-- SUB_LEADER 허용 기능 설정 (공대장 전용). 예: {"ROSTER_EDIT": true, "ANNOUNCE": false}
create function public.set_sub_leader_permissions(p_party uuid, p_permissions jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_key text;
  v_val jsonb;
begin
  if not private.is_party_owner(p_party) then raise exception 'forbidden' using errcode = '42501'; end if;
  if jsonb_typeof(p_permissions) <> 'object' then
    raise exception 'permissions must be an object' using errcode = '22023';
  end if;

  for v_key, v_val in select * from jsonb_each(p_permissions) loop
    if jsonb_typeof(v_val) <> 'boolean' then
      raise exception 'permission value must be boolean: %', v_key using errcode = '22023';
    end if;
    update public.party_permissions
       set granted = (v_val)::boolean, updated_by = auth.uid(), updated_at = now()
     where party_id = p_party and feature_key = v_key;
    if not found then raise exception 'unknown permission: %', v_key using errcode = '22023'; end if;
  end loop;

  perform private.write_audit(p_party, 'permissions.update', 'party', p_party::text, null, p_permissions);
end $$;

-- RPC는 로그인 사용자만 호출할 수 있습니다.
revoke execute on all functions in schema public from public, anon;
grant execute on all functions in schema public to authenticated;
