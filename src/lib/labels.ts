import type { FeatureKey, InviteReason, JobRole, PartyRole, PartyType } from '@/types/db'

export const PARTY_TYPE_LABEL: Record<PartyType, string> = {
  EXTREME: '극만신',
  SAVAGE: '영식',
  ULTIMATE: '절',
  UNREAL: '환상',
  OTHER: '기타',
}
export const PARTY_TYPES = Object.keys(PARTY_TYPE_LABEL) as PartyType[]

export const ROLE_LABEL: Record<PartyRole, string> = {
  OWNER: '공대장',
  SUB_LEADER: '부공대장',
  MEMBER: '공대원',
}

export const JOB_ROLE_LABEL: Record<JobRole, string> = {
  TANK: '탱커',
  HEALER: '힐러',
  MELEE: '근거리 딜러',
  PHYSICAL_RANGED: '원거리 물리 딜러',
  MAGICAL_RANGED: '원거리 마법 딜러',
}
export const JOB_ROLES = Object.keys(JOB_ROLE_LABEL) as JobRole[]

export const FEATURE_LABEL: Record<FeatureKey, string> = {
  SCHEDULE_EDIT: '일정 등록·수정',
  ROSTER_EDIT: '파티 로스터 편집',
  RAID_EDIT: '레이드 진행 기록',
  ANNOUNCE: '공지 작성',
  MEMBER_MANAGE: '공대원 관리 (초대·가입 승인·추방)',
  ATTENDANCE_MANAGE: '참석 관리 (마감·대타 지정)',
  DISCORD_NOTIFY: '디스코드 알림 전송',
}
export const FEATURE_KEYS = Object.keys(FEATURE_LABEL) as FeatureKey[]

export const INVITE_REASON_LABEL: Record<InviteReason, string> = {
  NOT_FOUND: '존재하지 않는 초대 링크예요.',
  REVOKED: '폐기된 초대 링크예요.',
  EXPIRED: '만료된 초대 링크예요.',
  USED_UP: '사용 횟수를 모두 소진한 초대 링크예요.',
  ARCHIVED: '보관된 공대라 가입할 수 없어요.',
  RECRUIT_CLOSED: '지금은 모집하지 않는 공대예요.',
  FULL: '공대 정원이 가득 찼어요.',
}
