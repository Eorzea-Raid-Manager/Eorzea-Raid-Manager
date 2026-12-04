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
  'roster.save_shared': '편집 링크로 로스터 저장',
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
  'party.archive': '공대를 보관했어요',
  'party.unarchive': '공대 보관을 해제했어요',
  'party.delete_request': '공대 삭제를 예약했어요',
  'party.delete_cancel': '공대 삭제를 취소했어요',
  'roster.share': '로스터 공유 링크를 만들었어요',
  'roster.share_edit': '로스터 편집 링크를 만들었어요',
  'roster.save_shared': '편집 링크로 로스터를 바꿨어요',
  'poll.create': '일정 투표를 만들었어요',
  'poll.confirm': '투표로 일정을 확정했어요',
  'poll.delete': '일정 투표를 삭제했어요',
  'loot.deliver': '장비 지급을 체크했어요',
  'loot.undeliver': '장비 지급 체크를 해제했어요',
  'discord.update': '디스코드 연동을 바꿨어요',
  'discord.delete': '디스코드 연동을 해제했어요',
}

export const REPORT_TARGET_LABEL = { PARTY: '공대', MEMBER: '공대원', ANNOUNCEMENT: '공지', SCHEDULE: '일정', PROFILE: '프로필' } as const
export const REPORT_STATUS_LABEL = { OPEN: '접수', REVIEWING: '검토 중', RESOLVED: '조치 완료', DISMISSED: '문제 없음' } as const

/** 운영자 처리 기록의 action 코드 */
export const ADMIN_ACTION_LABEL: Record<string, string> = {
  'admin.user_delete': '강제 탈퇴',
  'admin.user_suspend': '계정 정지',
  'admin.user_unsuspend': '정지 해제',
  'admin.report_status': '신고 처리',
  'admin.party_hide': '공대 공개 해제',
}

export const LOOT_SLOT_LABEL = {
  WEAPON: '무기', HEAD: '머리', BODY: '몸통', HANDS: '손', LEGS: '다리', FEET: '발',
  EARRING: '귀걸이', NECKLACE: '목걸이', BRACELET: '팔찌', RING: '반지', MATERIAL: '강화 재료', TOKEN: '교환 아이템', OTHER: '기타',
} as const

export const LOOT_VIA_LABEL = { DROP: '드롭', PURCHASE: '구매', EXCHANGE: '교환', OTHER: '기타' } as const

import type { InquiryStatus, InquiryType, NoticeCategory } from '@/types/db'
export const NOTICE_CATEGORY_LABEL: Record<NoticeCategory, string> = { NOTICE: '공지', MAINTENANCE: '점검', UPDATE: '업데이트' }
export const NOTICE_CATEGORY_TONE: Record<NoticeCategory, 'gold' | 'warn' | 'ok'> = { NOTICE: 'gold', MAINTENANCE: 'warn', UPDATE: 'ok' }

export const INQUIRY_TYPE_LABEL: Record<InquiryType, string> = { BUG: '버그 신고', QUESTION: '사용 문의', SUGGESTION: '기능 제안', ACCOUNT: '계정·개인정보' }
export const INQUIRY_STATUS_LABEL: Record<InquiryStatus, string> = { OPEN: '접수', REVIEWING: '확인중', ANSWERED: '답변 완료', CLOSED: '종료' }
export const INQUIRY_STATUS_TEXT: Record<InquiryStatus, string> = { OPEN: 'text-warn', REVIEWING: 'text-ink', ANSWERED: 'text-ok', CLOSED: 'text-muted' }
