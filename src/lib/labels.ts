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

import type { AttendanceStatus } from '@/types/db'

export const ATTENDANCE_LABEL: Record<AttendanceStatus, string> = {
  AVAILABLE: '참석',
  PARTIAL: '부분 참석',
  UNAVAILABLE: '불참',
  PENDING: '미응답',
}
export const ATTENDANCE_TONE: Record<AttendanceStatus, 'ok' | 'warn' | 'danger' | 'muted'> = {
  AVAILABLE: 'ok',
  PARTIAL: 'warn',
  UNAVAILABLE: 'danger',
  PENDING: 'muted',
}

export const SCHEDULE_ACTION_LABEL: Record<string, string> = {
  create: '일정 등록',
  update: '일정 수정',
  cancel: '일정 취소',
  restore: '취소 해제',
  'attendance.close': '참석 마감',
  'attendance.reopen': '참석 마감 해제',
  'roster.save': '로스터 저장',
  'roster.copy': '로스터 복사',
  'roster.template': '템플릿 적용',
}

export const RAID_STATUS_LABEL = { NOT_STARTED: '시작 전', PROGRESS: '진행 중', CLEAR: '클리어' } as const
export const RAID_STATUS_TONE = { NOT_STARTED: 'muted', PROGRESS: 'gold', CLEAR: 'ok' } as const

export const REPORT_REASON_LABEL = {
  ABUSE: '욕설·비하·혐오 표현',
  SPAM_AD: '광고·스팸',
  IMPERSONATION: '사칭',
  PRIVACY: '개인정보 노출',
  SCAM: '사기·외부 유도',
  FAKE_ATTENDANCE: '허위 출석·부정 이용',
  OTHER: '기타',
} as const

/** 감사 로그의 action 코드를 사람이 읽는 문장으로 */
export const AUDIT_ACTION_LABEL: Record<string, string> = {
  'party.create': '공대를 만들었어요',
  'party.archive': '공대를 보관했어요',
  'party.transfer': '공대장을 위임했어요',
  'permissions.update': '부공대장 권한을 바꿨어요',
  'invite.create': '초대 링크를 만들었어요',
  'invite.revoke': '초대 링크를 폐기했어요',
  'join.request': '가입을 신청했어요',
  'join.approve': '가입을 승인했어요',
  'join.reject': '가입을 거절했어요',
  'member.role': '공대원 역할을 바꿨어요',
  'member.remove': '공대원을 추방했어요',
  'member.leave': '공대를 떠났어요',
  'schedule.create_series': '반복 일정을 만들었어요',
  'schedule.update_following': '이후 일정을 한꺼번에 수정했어요',
  'schedule.delete': '일정을 삭제했어요',
  'schedule.delete_following': '이후 일정을 한꺼번에 삭제했어요',
  'raid.delete': '레이드 기록을 삭제했어요',
  'discord.update': '디스코드 연동을 바꿨어요',
  'discord.delete': '디스코드 연동을 해제했어요',
}
