-- Phase 1: RLS. 기본은 전부 거부, 필요한 것만 허용합니다.
-- 클라이언트가 보낸 user_id, party_id는 믿지 않고 auth.uid() 기준으로 서버에서 판단합니다.

-- 이후 만들어지는 테이블·함수도 기본적으로 닫아 둡니다.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke execute on functions from public, anon;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;

alter table public.jobs                enable row level security;
alter table public.time_slots          enable row level security;
alter table public.profiles            enable row level security;
alter table public.platform_admins     enable row level security;
alter table public.parties             enable row level security;
alter table public.party_members       enable row level security;
alter table public.party_permissions   enable row level security;
alter table public.party_invites       enable row level security;
alter table public.party_join_requests enable row level security;
alter table public.audit_logs          enable row level security;

-- 읽기 전용 참조 데이터
grant select on public.jobs, public.time_slots to authenticated;
create policy jobs_read on public.jobs for select to authenticated using (true);
create policy time_slots_read on public.time_slots for select to authenticated using (true);

-- profiles: 본인, 같은 공대원, 가입 심사자만 조회 / 본인만 수정
grant select on public.profiles to authenticated;
grant update (nickname, avatar_path, character_name, home_world, data_center, main_job, intro)
  on public.profiles to authenticated;
create policy profiles_select on public.profiles for select to authenticated using (
  id = (select auth.uid())
  or private.shares_party_with(id)
  or private.can_review_applicant(id)
  or private.is_platform_admin());
create policy profiles_update_own on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- platform_admins: 클라이언트 접근 없음 (정책 없음 = 전부 거부)

-- parties: 소속 공대원만 조회 / 설정 수정은 공대장만 / 생성·보관은 RPC
grant select on public.parties to authenticated;
grant update (name, intro, type, max_members, recruit_status, is_public, discord_invite_url,
              recruiting_jobs, active_slots, regular_schedule_note)
  on public.parties to authenticated;
create policy parties_select on public.parties for select to authenticated
  using (private.is_party_member(id) or private.is_platform_admin());
create policy parties_update_owner on public.parties for update to authenticated
  using (private.is_party_owner(id) and archived_at is null)
  with check (private.is_party_owner(id));

-- party_members: 같은 공대원만 조회 / 본인 직업 정보만 직접 수정 (역할 변경은 RPC)
grant select on public.party_members to authenticated;
grant update (main_job, sub_job) on public.party_members to authenticated;
create policy party_members_select on public.party_members for select to authenticated
  using (private.is_party_member(party_id) or private.is_platform_admin());
create policy party_members_update_own_jobs on public.party_members for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- party_permissions: 공대원 조회 / 변경은 RPC(공대장 전용)
grant select on public.party_permissions to authenticated;
create policy party_permissions_select on public.party_permissions for select to authenticated
  using (private.is_party_member(party_id));

-- party_invites: 공대원 관리 권한자만 조회 / 생성·폐기는 RPC
grant select on public.party_invites to authenticated;
create policy party_invites_select on public.party_invites for select to authenticated
  using (private.has_party_permission(party_id, 'MEMBER_MANAGE'));

-- party_join_requests: 본인 신청 또는 심사 권한자만 조회 / 변경은 RPC
grant select on public.party_join_requests to authenticated;
create policy party_join_requests_select on public.party_join_requests for select to authenticated
  using (user_id = (select auth.uid()) or private.has_party_permission(party_id, 'MEMBER_MANAGE'));

-- audit_logs: 공대장(및 플랫폼 관리자)만 조회 / 쓰기는 서버 함수만
grant select on public.audit_logs to authenticated;
create policy audit_logs_select on public.audit_logs for select to authenticated
  using (private.is_party_owner(party_id) or private.is_platform_admin());
