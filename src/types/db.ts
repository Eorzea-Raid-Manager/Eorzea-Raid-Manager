// Phase 1 테이블의 수기 타입입니다.
// Supabase 프로젝트를 연결한 뒤에는 `npm run db:types` 로 생성한 타입으로 교체할 수 있습니다.

export type PartyRole = 'OWNER' | 'SUB_LEADER' | 'MEMBER'
export type PartyType = 'EXTREME' | 'SAVAGE' | 'ULTIMATE' | 'UNREAL' | 'OTHER'
export type RecruitStatus = 'OPEN' | 'CLOSED'
export type JobRole = 'TANK' | 'HEALER' | 'MELEE' | 'PHYSICAL_RANGED' | 'MAGICAL_RANGED'
export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED'
export type FeatureKey =
  | 'SCHEDULE_EDIT'
  | 'ROSTER_EDIT'
  | 'RAID_EDIT'
  | 'ANNOUNCE'
  | 'MEMBER_MANAGE'
  | 'ATTENDANCE_MANAGE'
  | 'DISCORD_NOTIFY'
export type InviteReason =
  | 'NOT_FOUND'
  | 'REVOKED'
  | 'EXPIRED'
  | 'USED_UP'
  | 'ARCHIVED'
  | 'RECRUIT_CLOSED'
  | 'FULL'

export interface Job {
  code: string
  name_ko: string
  role: JobRole
  icon_url: string | null
  sort_order: number
  is_active: boolean
}

export interface TimeSlot {
  code: string
  label_ko: string
  start_hour: number
  end_hour: number
  sort_order: number
}

export interface Profile {
  id: string
  nickname: string
  avatar_path: string | null
  character_name: string | null
  home_world: string | null
  data_center: string | null
  main_job: string | null
  intro: string | null
}

export interface Party {
  id: string
  name: string
  intro: string | null
  type: PartyType
  max_members: number
  recruit_status: RecruitStatus
  is_public: boolean
  discord_invite_url: string | null
  recruiting_jobs: string[]
  active_slots: string[]
  regular_schedule_note: string | null
  archived_at: string | null
  created_at: string
}

export interface PartyMember {
  id: string
  party_id: string
  user_id: string
  role: PartyRole
  main_job: string | null
  sub_job: string | null
  joined_at: string
  profiles: Pick<Profile, 'nickname' | 'avatar_path' | 'character_name'> | null
}

export interface PartyInvite {
  id: string
  party_id: string
  token: string
  expires_at: string
  max_uses: number | null
  used_count: number
  revoked_at: string | null
  created_at: string
}

export interface JoinRequest {
  id: string
  party_id: string
  user_id: string
  status: JoinRequestStatus
  message: string | null
  created_at: string
  applicant: Pick<Profile, 'nickname' | 'character_name' | 'main_job'> | null
}

export interface InvitePreview {
  party_id: string | null
  name: string | null
  intro: string | null
  type: PartyType | null
  member_count: number | null
  max_members: number | null
  valid: boolean
  reason: InviteReason | null
}
