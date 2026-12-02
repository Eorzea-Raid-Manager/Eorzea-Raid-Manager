-- Phase 1: RLS와 RPC에서 쓰는 내부 헬퍼 (private 스키마, API로 노출되지 않음)
-- 모두 security definer 이므로 RLS 순환 참조 없이 소속·역할을 확인할 수 있습니다.

create function private.is_platform_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.platform_admins where user_id = auth.uid())
$$;

create function private.party_role_of(p_party uuid) returns public.party_role
language sql stable security definer set search_path = '' as $$
  select role from public.party_members where party_id = p_party and user_id = auth.uid()
$$;

create function private.is_party_member(p_party uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.party_members where party_id = p_party and user_id = auth.uid())
$$;

create function private.is_party_owner(p_party uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.party_members
                 where party_id = p_party and user_id = auth.uid() and role = 'OWNER')
$$;

-- 공대장은 항상 true, SUB_LEADER는 party_permissions에서 허용된 기능만 true
create function private.has_party_permission(p_party uuid, p_feature text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case
      when m.role = 'OWNER' then true
      when m.role = 'SUB_LEADER' then coalesce((
        select pp.granted from public.party_permissions pp
        where pp.party_id = p_party and pp.feature_key = p_feature), false)
      else false
    end
    from public.party_members m
    where m.party_id = p_party and m.user_id = auth.uid()
  ), false)
$$;

create function private.shares_party_with(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.party_members a
    join public.party_members b on b.party_id = a.party_id
    where a.user_id = auth.uid() and b.user_id = p_user)
$$;

-- 가입 심사자는 신청자의 프로필을 볼 수 있어야 합니다.
create function private.can_review_applicant(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.party_join_requests r
    where r.user_id = p_user and r.status = 'PENDING'
      and private.has_party_permission(r.party_id, 'MEMBER_MANAGE'))
$$;

-- 감사 로그 기록: 직접 호출 불가, security definer RPC 안에서만 사용
create function private.write_audit(
  p_party uuid, p_action text, p_target_type text, p_target_id text,
  p_before jsonb, p_after jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.audit_logs (party_id, actor_id, action, target_type, target_id, before, after)
  values (p_party, auth.uid(), p_action, p_target_type, p_target_id, p_before, p_after)
$$;

revoke execute on all functions in schema private from public, anon;
grant usage on schema private to authenticated, service_role;
grant execute on function
  private.is_platform_admin(), private.party_role_of(uuid), private.is_party_member(uuid),
  private.is_party_owner(uuid), private.has_party_permission(uuid, text),
  private.shares_party_with(uuid), private.can_review_applicant(uuid)
  to authenticated;
