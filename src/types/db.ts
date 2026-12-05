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
  deletion_scheduled_at: string | null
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

// ───────── Phase 2: 일정 · 참석 · 로스터 ─────────
export type RecurrenceRule = 'WEEKLY' | 'BIWEEKLY'
export type AttendanceStatus = 'AVAILABLE' | 'PARTIAL' | 'UNAVAILABLE' | 'PENDING'
export type PositionKind = 'TANK' | 'HEALER' | 'DPS'

export interface Schedule {
  id: string
  party_id: string
  recurrence_id: string | null
  original_start_at: string | null
  title: string
  content_type: PartyType
  start_at: string
  end_at: string
  goal: string | null
  description: string | null
  reference_url: string | null
  attendance_deadline: string | null
  is_cancelled: boolean
  cancel_reason: string | null
  created_by: string | null
  created_at: string
}

/** 개인 통합 캘린더용: 공대 이름을 함께 불러온 일정 */
export type ScheduleWithParty = Schedule & { parties: Pick<Party, 'id' | 'name'> | null }

export interface Attendance {
  schedule_id: string
  user_id: string
  party_id: string
  status: AttendanceStatus
  expected_arrival_at: string | null
  expected_leave_at: string | null
  reason: string | null
  responded_at: string | null
}

export interface ReadyCheckLog {
  sent_at: string
  /** 보낼 때 응답이 없던 사람 수 */
  pending: number
  /** 실제로 알림이 만들어진 사람 수 (알림을 끈 사람은 빠집니다) */
  notified: number
}

export interface AttendanceHistory {
  id: string
  user_id: string
  from_status: AttendanceStatus
  to_status: AttendanceStatus
  changed_by: string | null
  changed_at: string
}

export interface ScheduleHistoryRow {
  id: string
  actor_id: string | null
  action: string
  detail: Record<string, unknown> | null
  created_at: string
}

export interface RosterPosition {
  code: string
  kind: PositionKind
  label_ko: string
  sort_order: number
}

export interface RosterAssignment {
  schedule_id: string
  position_code: string
  member_user_id: string | null
  job_code: string | null
  is_substitute: boolean
  substitute_name: string | null
}

/** 로스터 편집 화면과 RPC가 주고받는 한 자리 */
export interface RosterDraftItem {
  position_code: string
  member_user_id: string | null
  job_code: string | null
  is_substitute: boolean
  substitute_name: string | null
}

export interface PartyTemplate {
  id: string
  party_id: string
  name: string
  roster_snapshot: RosterDraftItem[]
  created_at: string
}

// ───────── Phase 3-A: 레이드 진행·공지·통계 ─────────
export type RaidStatus = 'NOT_STARTED' | 'PROGRESS' | 'CLEAR'
export type AttemptResult = 'WIPE' | 'CLEAR'

export interface RaidProgress {
  id: string
  party_id: string
  content_type: PartyType
  raid_name: string
  floor: number | null
  current_progress: string | null
  target_progress: string | null
  status: RaidStatus
  cleared_at: string | null
  video_url: string | null
  material_url: string | null
  notes: string | null
  updated_at: string
}

export interface RaidAttempt {
  id: string
  party_id: string
  raid_progress_id: string
  schedule_id: string | null
  attempt_no: number
  result: AttemptResult
  progress_note: string | null
  attempted_at: string
}

export interface Announcement {
  id: string
  party_id: string
  title: string
  body: string
  is_pinned: boolean
  created_by: string | null
  created_at: string
  updated_at: string
}

export interface MemberStat {
  user_id: string
  nickname: string
  available: number
  partial: number
  unavailable: number
  pending: number
  total: number
  rate: number | null
}

export interface PartyStats {
  schedules_total: number
  schedules_cancelled: number
  attempts_total: number
  attempts_clear: number
  clears: number
  attended: number
  expected: number
  members: MemberStat[]
  monthly: Array<{ month: string; schedules: number; rate: number | null }>
}

// ───────── Phase 3-B: 알림 ─────────
export type NotificationKind =
  | 'SCHEDULE_NEW' | 'SCHEDULE_CANCELLED' | 'ANNOUNCEMENT' | 'JOIN_REQUEST' | 'JOIN_APPROVED' | 'JOIN_REJECTED' | 'RAID_CLEAR' | 'INQUIRY_REPLY'

export interface AppNotification {
  id: string
  user_id: string
  party_id: string | null
  kind: NotificationKind
  title: string
  body: string | null
  link: string | null
  read_at: string | null
  created_at: string
}

// ───────── Phase 3-C: 공개 공대 찾기·신고 ─────────
export interface PublicParty {
  id: string
  name: string
  intro: string | null
  type: PartyType
  recruit_status: 'OPEN' | 'CLOSED'
  recruiting_jobs: string[]
  active_slots: string[]
  regular_schedule_note: string | null
  member_count: number
  max_members: number
  is_member: boolean
  has_pending: boolean
}

export type ReportReason = 'ABUSE' | 'SPAM_AD' | 'IMPERSONATION' | 'PRIVACY' | 'SCAM' | 'FAKE_ATTENDANCE' | 'OTHER'
export type ReportTarget = 'PARTY' | 'MEMBER' | 'ANNOUNCEMENT' | 'SCHEDULE' | 'PROFILE'

// ───────── Phase 3-D: 디스코드 ─────────
export interface DiscordStatus { configured: boolean; enabled: boolean; hint: string | null }
export interface DeliveryRow {
  id: string
  kind: string
  content: string
  status: 'PENDING' | 'SENT' | 'FAILED'
  attempts: number
  last_error: string | null
  created_at: string
  sent_at: string | null
}

// ───────── Phase 4: 감사 로그 ─────────
export interface AuditLogRow {
  id: string | number
  action: string
  target_type: string | null
  target_id: string | null
  actor_id: string | null
  actor_nickname: string | null
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  created_at: string
}

// ───────── 플랫폼 관리자 ─────────
export interface AdminOverview { total_users: number; new_users_7d: number; active_parties: number; open_reports: number }
export interface AdminUserRow {
  id: string
  email: string | null
  nickname: string
  character_name: string | null
  home_world: string | null
  created_at: string
  last_sign_in_at: string | null
  email_confirmed_at: string | null
  party_count: number
  owned_party_count: number
  is_admin: boolean
  banned_until: string | null
  total_count: number
}
export interface AdminActionRow {
  id: string | number
  action: string
  target_id: string | null
  actor_nickname: string | null
  before: { nickname?: string; label?: string } | null
  after: { reason?: string; transferred?: number; deleted_parties?: number; status?: string; until?: string | null; count?: number } | null
  created_at: string
}
export type ReportStatus = 'OPEN' | 'REVIEWING' | 'RESOLVED' | 'DISMISSED'
export interface AdminReportRow {
  id: string
  target_type: ReportTarget
  target_id: string
  party_id: string | null
  party_name: string | null
  target_user_id: string | null
  target_label: string | null
  reporter_nickname: string | null
  reason: ReportReason
  detail: string | null
  status: ReportStatus
  created_at: string
  same_target_count: number
  target_banned: boolean
  party_is_public: boolean | null
  total_count: number
}

// ───────── 일정 투표 · 예비 인원 ─────────
export type PollStatus = 'OPEN' | 'CLOSED' | 'CONFIRMED'
export type PollAnswer = 'YES' | 'MAYBE' | 'NO'
export interface SchedulePoll {
  id: string
  party_id: string
  title: string
  note: string | null
  status: PollStatus
  schedule_id: string | null
  confirmed_option: string | null
  created_at: string
}
export interface PollOption { id: string; poll_id: string; start_at: string; end_at: string }
export interface PollVote { option_id: string; poll_id: string; user_id: string; answer: PollAnswer }
export interface PartyReserve {
  id: string
  party_id: string
  user_id: string | null
  display_name: string | null
  job_codes: string[]
  note: string | null
}

export type LootSlot = 'WEAPON' | 'HEAD' | 'BODY' | 'HANDS' | 'LEGS' | 'FEET' | 'EARRING' | 'NECKLACE' | 'BRACELET' | 'RING' | 'MATERIAL' | 'TOKEN' | 'OTHER'

export interface LootRecord {
  id: string
  party_id: string
  raid_progress_id: string | null
  floor: number | null
  item_name: string
  slot: LootSlot
  recipient_user_id: string | null
  recipient_name: string
  obtained_on: string
  note: string | null
  acquired_via: LootVia
  job_code: string | null
  item_icon: number | null
  delivered_at: string | null
  delivered_by: string | null
  created_at: string
}

export type LootVia = 'DROP' | 'PURCHASE' | 'EXCHANGE' | 'OTHER'

export interface SharedRoster {
  party_name: string
  title: string
  content_type: PartyType
  start_at: string
  end_at: string
  cancelled: boolean
  expires_at: string
  can_edit: boolean
  /** 편집 링크이고, 로그인했고, 일정이 열려 있어 지금 저장할 수 있는지 */
  editable: boolean
  members: Array<{ user_id: string; nickname: string }>
  assignments: Array<{ position: string; label: string; kind: PositionKind; name: string | null; member_user_id: string | null; substitute_name: string | null; job: string | null; job_name: string | null; job_role: JobRole | null; icon_url: string | null; is_substitute: boolean }>
}

// ───────── 서비스 공지사항 ─────────
export type NoticeCategory = 'NOTICE' | 'MAINTENANCE' | 'UPDATE'
export interface NoticeListItem {
  id: string
  category: NoticeCategory
  title: string
  excerpt: string
  is_pinned: boolean
  created_at: string
}
export interface Notice {
  id: string
  category: NoticeCategory
  title: string
  body: string
  is_pinned: boolean
  created_at: string
  updated_at: string
}
export interface AdminNotice extends Notice { is_published: boolean }

// ───────── 문의·버그 신고 ─────────
export type InquiryType = 'BUG' | 'QUESTION' | 'SUGGESTION' | 'ACCOUNT'
export type InquiryStatus = 'OPEN' | 'REVIEWING' | 'ANSWERED' | 'CLOSED'

export interface InquiryListItem {
  id: string
  type: InquiryType
  title: string
  status: InquiryStatus
  created_at: string
  updated_at: string
}

export interface InquiryDetail {
  inquiry: {
    id: string
    type: InquiryType
    title: string
    body: string
    status: InquiryStatus
    created_at: string
    nickname?: string | null
    context?: { url?: string; agent?: string }
  }
  messages: Array<{ id: string; is_staff: boolean; body: string; created_at: string }>
  attachments: Array<{ id: string; path: string; file_name: string; size_bytes: number }>
}

export interface AdminInquiryRow extends InquiryListItem {
  nickname: string | null
  attachment_count: number | string
  total_count: number | string
}
