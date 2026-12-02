import type { Attendance, AttendanceStatus, Job, PartyMember, PositionKind } from '@/types/db'
import { formatSeoul } from './time'

// 한국 시간(UTC+9, 서머타임 없음) 기준 날짜 계산. 날짜 키는 'YYYY-MM-DD' 문자열입니다.
const KST_OFFSET = '+09:00'

export function kstInputToIso(value: string) {
  return new Date(`${value}:00${KST_OFFSET}`).toISOString()
}
export function isoToKstInput(iso: string) {
  return formatSeoul(iso, "yyyy-MM-dd'T'HH:mm")
}
export function dayKey(iso: string) {
  return formatSeoul(iso, 'yyyy-MM-dd')
}
export function todayKey(now: Date = new Date()) {
  return dayKey(now.toISOString())
}
export function addDays(key: string, n: number) {
  const d = new Date(`${key}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}
/** 0 = 일요일 */
export function weekdayOf(key: string) {
  return new Date(`${key}T00:00:00Z`).getUTCDay()
}
export function startOfWeekKey(key: string) {
  return addDays(key, -weekdayOf(key))
}
export function monthStartKey(key: string) {
  return `${key.slice(0, 7)}-01`
}
export function addMonths(key: string, n: number) {
  const [y, m] = key.split('-').map(Number)
  const d = new Date(Date.UTC(y, m - 1 + n, 1))
  return d.toISOString().slice(0, 10)
}
/** 월 달력 칸: 일요일 시작, 항상 6주(42칸) */
export function monthGrid(key: string) {
  const first = startOfWeekKey(monthStartKey(key))
  return Array.from({ length: 42 }, (_, i) => addDays(first, i))
}
/** [fromKey, toKey) 날짜 범위를 DB 조회용 시각 범위로 */
export function dayRange(fromKey: string, toKeyExclusive: string) {
  return { from: kstInputToIso(`${fromKey}T00:00`), to: kstInputToIso(`${toKeyExclusive}T00:00`) }
}
export const WEEKDAY_SHORT = ['일', '월', '화', '수', '목', '금', '토']
/** ISO 요일(1=월 … 7=일)로 변환 */
export const isoWeekday = (key: string) => (weekdayOf(key) === 0 ? 7 : weekdayOf(key))

// ───────── 겹침 ─────────
type Span = { id: string; start_at: string; end_at: string; is_cancelled?: boolean }

export function overlaps(a: Span, b: Span) {
  return new Date(a.start_at) < new Date(b.end_at) && new Date(b.start_at) < new Date(a.end_at)
}

/** 서로 겹치는 일정 id를 모읍니다. 취소된 일정은 제외합니다. */
export function findConflicts(items: Span[]) {
  const live = items.filter((i) => !i.is_cancelled).sort((a, b) => a.start_at.localeCompare(b.start_at))
  const result = new Map<string, string[]>()
  for (let i = 0; i < live.length; i++) {
    for (let j = i + 1; j < live.length; j++) {
      if (new Date(live[j].start_at) >= new Date(live[i].end_at)) break
      if (overlaps(live[i], live[j])) {
        result.set(live[i].id, [...(result.get(live[i].id) ?? []), live[j].id])
        result.set(live[j].id, [...(result.get(live[j].id) ?? []), live[i].id])
      }
    }
  }
  return result
}

// ───────── 참석 집계 ─────────
export type AttendanceCounts = Record<AttendanceStatus, number>

/** 응답 행이 없는 공대원은 미응답으로 셉니다. */
export function attendanceCounts(memberIds: string[], rows: Pick<Attendance, 'user_id' | 'status'>[]): AttendanceCounts {
  const byUser = new Map(rows.map((r) => [r.user_id, r.status]))
  const counts: AttendanceCounts = { AVAILABLE: 0, PARTIAL: 0, UNAVAILABLE: 0, PENDING: 0 }
  for (const id of memberIds) counts[byUser.get(id) ?? 'PENDING']++
  return counts
}

export function isAttendanceClosed(deadline: string | null, now: Date = new Date()) {
  return deadline !== null && now > new Date(deadline)
}

// ───────── 대타 후보 ─────────
const KIND_ROLES: Record<PositionKind, Job['role'][]> = {
  TANK: ['TANK'],
  HEALER: ['HEALER'],
  DPS: ['MELEE', 'PHYSICAL_RANGED', 'MAGICAL_RANGED'],
}
const STATUS_RANK: Record<AttendanceStatus, number> = { AVAILABLE: 0, PARTIAL: 1, PENDING: 2, UNAVAILABLE: 9 }

export type SubstituteCandidate = { member: PartyMember; status: AttendanceStatus; jobCode: string | null; matchedBy: 'main' | 'sub' | null }

/**
 * 해당 자리(탱커·힐러·딜러)에 넣을 수 있는 공대원 후보.
 * 이미 배치된 사람과 불참자는 제외하고, 참석 응답 → 주직업 일치 순으로 정렬합니다.
 */
export function suggestSubstitutes(
  kind: PositionKind,
  members: PartyMember[],
  attendance: Pick<Attendance, 'user_id' | 'status'>[],
  assignedUserIds: string[],
  jobs: Pick<Job, 'code' | 'role'>[],
): SubstituteCandidate[] {
  const roleOf = new Map(jobs.map((j) => [j.code, j.role]))
  const statusOf = new Map(attendance.map((a) => [a.user_id, a.status]))
  const fits = (code: string | null) => !!code && KIND_ROLES[kind].includes(roleOf.get(code) as Job['role'])
  const out: SubstituteCandidate[] = []
  for (const m of members) {
    if (assignedUserIds.includes(m.user_id)) continue
    const status = statusOf.get(m.user_id) ?? 'PENDING'
    if (status === 'UNAVAILABLE') continue
    if (fits(m.main_job)) out.push({ member: m, status, jobCode: m.main_job, matchedBy: 'main' })
    else if (fits(m.sub_job)) out.push({ member: m, status, jobCode: m.sub_job, matchedBy: 'sub' })
  }
  return out.sort((a, b) =>
    STATUS_RANK[a.status] - STATUS_RANK[b.status] ||
    (a.matchedBy === 'main' ? 0 : 1) - (b.matchedBy === 'main' ? 0 : 1) ||
    a.member.joined_at.localeCompare(b.member.joined_at))
}
