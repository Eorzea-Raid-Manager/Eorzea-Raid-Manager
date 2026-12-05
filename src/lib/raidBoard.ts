import type { Attendance, AttendanceStatus, Job, PartyMember, PositionKind, RosterAssignment, RosterPosition } from '@/types/db'

/** 레이드 상황판 한 줄이 가질 수 있는 응답 상태 */
export type BoardState = 'READY' | 'PARTIAL' | 'PENDING' | 'ABSENT' | 'SUB' | 'EMPTY'

export interface BoardRow {
  key: string
  /** MT·ST·H1… 로스터 자리. 로스터를 짜지 않았으면 '—' */
  slot: string
  kind: PositionKind | null
  jobCode: string | null
  jobName: string | null
  name: string | null
  state: BoardState
  /** 부분 참석의 "22:00 합류" 같은 보조 문구 */
  note: string | null
  /** 부분 참석의 도착·퇴장 시각(ms). 없으면 null */
  arrivalAt: number | null
  leaveAt: number | null
  me: boolean
}

export const STATE_FROM_ATTENDANCE: Record<AttendanceStatus, BoardState> = {
  AVAILABLE: 'READY', PARTIAL: 'PARTIAL', UNAVAILABLE: 'ABSENT', PENDING: 'PENDING',
}

type JobLite = Pick<Job, 'code' | 'name_ko' | 'role'>

const KIND_OF_ROLE: Record<Job['role'], PositionKind> = {
  TANK: 'TANK', HEALER: 'HEALER', MELEE: 'DPS', PHYSICAL_RANGED: 'DPS', MAGICAL_RANGED: 'DPS',
}

export interface BuildInput {
  positions: Pick<RosterPosition, 'code' | 'kind'>[]
  roster: RosterAssignment[]
  attendance: Pick<Attendance, 'user_id' | 'status' | 'expected_arrival_at' | 'expected_leave_at'>[]
  members: PartyMember[]
  jobs: JobLite[]
  meId: string
  /** ISO 시각 → "22:00" */
  fmtTime: (iso: string) => string
}

/**
 * 로스터·응답·공대원 정보를 상황판 줄로 합칩니다.
 * 로스터에 사람이 한 명도 없으면(아직 안 짰으면) 공대원 전체를 응답 상태와 함께 보여 줍니다.
 */
export function buildBoardRows(input: BuildInput): BoardRow[] {
  const { positions, roster, attendance, members, jobs, meId, fmtTime } = input
  const memberById = new Map(members.map((m) => [m.user_id, m]))
  const attById = new Map(attendance.map((a) => [a.user_id, a]))
  const jobByCode = new Map(jobs.map((j) => [j.code, j]))

  const stateOf = (userId: string): { state: BoardState; note: string | null; arrivalAt: number | null; leaveAt: number | null } => {
    const a = attById.get(userId)
    const state = STATE_FROM_ATTENDANCE[a?.status ?? 'PENDING']
    let note: string | null = null
    let arrivalAt: number | null = null
    let leaveAt: number | null = null
    if (state === 'PARTIAL' && a) {
      if (a.expected_arrival_at) { note = `${fmtTime(a.expected_arrival_at)} 합류`; arrivalAt = new Date(a.expected_arrival_at).getTime() }
      if (a.expected_leave_at) {
        leaveAt = new Date(a.expected_leave_at).getTime()
        if (!note) note = `${fmtTime(a.expected_leave_at)} 퇴장`
      }
    }
    return { state, note, arrivalAt, leaveAt }
  }
  const nameOf = (userId: string) => memberById.get(userId)?.profiles?.nickname ?? '알 수 없음'

  const placed = roster.some((r) => r.member_user_id || r.substitute_name)
  if (!placed) {
    return members.map((m) => {
      const job = m.main_job ? jobByCode.get(m.main_job) : undefined
      return {
        key: m.user_id, slot: '—', kind: job ? KIND_OF_ROLE[job.role] : null, jobCode: m.main_job,
        jobName: job?.name_ko ?? null, name: nameOf(m.user_id), ...stateOf(m.user_id), me: m.user_id === meId,
      } satisfies BoardRow
    })
  }

  const byPos = new Map(roster.map((r) => [r.position_code, r]))
  return positions.map((p) => {
    const r = byPos.get(p.code)
    const base = { key: p.code, slot: p.code, kind: p.kind, me: false }
    if (!r || (!r.member_user_id && !r.substitute_name)) {
      return { ...base, jobCode: null, jobName: null, name: null, state: 'EMPTY', note: null, arrivalAt: null, leaveAt: null }
    }
    const code = r.job_code ?? (r.member_user_id ? memberById.get(r.member_user_id)?.main_job ?? null : null)
    const jobName = code ? jobByCode.get(code)?.name_ko ?? null : null
    if (r.substitute_name || !r.member_user_id) {
      return { ...base, jobCode: code, jobName, name: r.substitute_name, state: 'SUB', note: null, arrivalAt: null, leaveAt: null }
    }
    return { ...base, jobCode: code, jobName, name: nameOf(r.member_user_id), ...stateOf(r.member_user_id), me: r.member_user_id === meId }
  })
}

export interface BoardSummary {
  total: number
  /** 참석 + 대타 */
  ready: number
  count: Record<BoardState, number>
  kinds: { kind: PositionKind; ready: number; total: number }[]
  /** 응답을 기다리는 사람들: "하나(H2)" */
  waiting: string[]
}

export function summarizeBoard(rows: BoardRow[]): BoardSummary {
  const count: Record<BoardState, number> = { READY: 0, PARTIAL: 0, PENDING: 0, ABSENT: 0, SUB: 0, EMPTY: 0 }
  for (const r of rows) count[r.state] += 1
  const kinds = (['TANK', 'HEALER', 'DPS'] as const).map((kind) => {
    const of = rows.filter((r) => r.kind === kind)
    return { kind, total: of.length, ready: of.filter((r) => r.state === 'READY' || r.state === 'SUB').length }
  }).filter((k) => k.total > 0)
  const waiting = rows.filter((r) => r.state === 'PENDING' && r.name).map((r) => (r.slot === '—' ? r.name! : `${r.name}(${r.slot})`))
  return { total: rows.length, ready: count.READY + count.SUB, count, kinds, waiting }
}

/** 시작까지 남은 시간. 이미 시작했으면 '진행 중' */
export function timeLeft(startIso: string, endIso: string, now: number = Date.now()): string {
  const start = new Date(startIso).getTime()
  if (now >= new Date(endIso).getTime()) return '종료'
  if (now >= start) return '진행 중'
  const mins = Math.floor((start - now) / 60000)
  const d = Math.floor(mins / 1440)
  const h = Math.floor((mins % 1440) / 60)
  const m = mins % 60
  if (d > 0) return `${d}일 ${h}시간`
  if (h > 0) return `${h}시간 ${m}분`
  return `${Math.max(m, 1)}분`
}


// ───────── 도착 시간 ─────────

export interface ArrivalSlot {
  /** 구간 시작·끝(ms) */
  from: number
  to: number
  /** 이 구간 내내 자리에 있는 확정 인원 */
  count: number
}

export interface ArrivalBar {
  key: string
  name: string
  /** 시작~끝을 0~1로 본 위치 */
  from: number
  to: number
  /** 도착·퇴장 시각(ms). 적지 않았으면 null */
  arrivalAt: number | null
  leaveAt: number | null
  /** 도착·퇴장 시각을 둘 다 적지 않은 부분 참석 */
  unknown: boolean
}

export interface ArrivalSummary {
  slots: ArrivalSlot[]
  bars: ArrivalBar[]
  /** 응답 대기자까지 모두 오면 모일 수 있는 최대 인원 (불참·빈 자리 제외) */
  max: number
  total: number
}

/** 구간 수: 1시간 단위, 최대 6칸 */
const MAX_SLOTS = 6

/**
 * 일정 시간을 1시간 안팎 구간으로 나눠 구간마다 확정 인원을 셉니다.
 * 부분 참석은 도착 시각이 구간 시작 이전이고 퇴장 시각이 구간 끝 이후일 때만 셉니다.
 */
export function summarizeArrival(rows: BoardRow[], startMs: number, endMs: number): ArrivalSummary {
  const span = Math.max(endMs - startMs, 1)
  const n = Math.min(Math.max(Math.ceil(span / 3_600_000), 1), MAX_SLOTS)
  const slots: ArrivalSlot[] = Array.from({ length: n }, (_, i) => {
    const from = startMs + (span * i) / n
    const to = startMs + (span * (i + 1)) / n
    let count = 0
    for (const r of rows) {
      if (r.state === 'READY' || r.state === 'SUB') count += 1
      else if (r.state === 'PARTIAL' && (r.arrivalAt ?? startMs) <= from && (r.leaveAt ?? endMs) >= to) count += 1
    }
    return { from, to, count }
  })
  const clamp = (v: number) => Math.min(Math.max((v - startMs) / span, 0), 1)
  const bars: ArrivalBar[] = rows.filter((r) => r.state === 'PARTIAL' && r.name).map((r) => ({
    key: r.key, name: r.name!, from: r.arrivalAt ? clamp(r.arrivalAt) : 0, to: r.leaveAt ? clamp(r.leaveAt) : 1,
    arrivalAt: r.arrivalAt, leaveAt: r.leaveAt, unknown: !r.arrivalAt && !r.leaveAt,
  }))
  const max = rows.filter((r) => r.state !== 'ABSENT' && r.state !== 'EMPTY').length
  return { slots, bars, max, total: rows.length }
}

// ───────── 장비 분배 요약 ─────────

/** 이번 주(월요일부터) 기록 중 지급한 건과 아직 못 준 건 */
export function summarizeLoot(records: { obtained_on: string; delivered_at: string | null }[], weekStartKey: string) {
  const week = records.filter((r) => r.obtained_on >= weekStartKey)
  const delivered = week.filter((r) => r.delivered_at).length
  return { total: week.length, delivered, pending: week.length - delivered }
}

// ───────── 마감·최근 응답 ─────────

/** "오늘 24:00", "내일 18:00", "12.10 21:00" */
export function deadlineLabel(deadlineIso: string | null, todayKey: string, tomorrowKey: string, fmt: (iso: string, pattern: string) => string, now: number = Date.now()): string {
  if (!deadlineIso) return '마감 없음'
  if (new Date(deadlineIso).getTime() <= now) return '마감됨'
  const day = fmt(deadlineIso, 'yyyy-MM-dd')
  const time = fmt(deadlineIso, 'HH:mm')
  if (day === todayKey) return `오늘 ${time}`
  if (day === tomorrowKey) return `내일 ${time}`
  return `${fmt(deadlineIso, 'MM.dd')} ${time}`
}

export interface RecentResponse {
  key: string
  at: string
  name: string
  from: AttendanceStatus
  to: AttendanceStatus
  note: string | null
}

interface HistoryLite { id: string; user_id: string; from_status: AttendanceStatus; to_status: AttendanceStatus; changed_at: string }

/** 응답 변경 기록 중 최근 몇 건. 부분 참석·불참은 지금 저장된 시간·사유를 덧붙입니다. */
export function recentResponses(
  history: HistoryLite[], members: PartyMember[], attendance: Pick<Attendance, 'user_id' | 'status' | 'expected_arrival_at' | 'expected_leave_at' | 'reason'>[],
  fmtTime: (iso: string) => string, limit = 3,
): RecentResponse[] {
  const nameOf = new Map(members.map((m) => [m.user_id, m.profiles?.nickname ?? '알 수 없음']))
  const attOf = new Map(attendance.map((a) => [a.user_id, a]))
  return [...history]
    .filter((h) => nameOf.has(h.user_id))
    .sort((a, b) => b.changed_at.localeCompare(a.changed_at))
    .slice(0, limit)
    .map((h) => {
      const a = attOf.get(h.user_id)
      let note: string | null = null
      if (a && a.status === h.to_status) {
        if (h.to_status === 'PARTIAL') note = a.expected_arrival_at ? `${fmtTime(a.expected_arrival_at)} 합류` : a.expected_leave_at ? `${fmtTime(a.expected_leave_at)} 퇴장` : null
        else if (h.to_status === 'UNAVAILABLE') note = a.reason?.trim() || null
      }
      return { key: h.id, at: h.changed_at, name: nameOf.get(h.user_id)!, from: h.from_status, to: h.to_status, note }
    })
}
