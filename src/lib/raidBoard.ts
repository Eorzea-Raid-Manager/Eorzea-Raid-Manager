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

  const stateOf = (userId: string): { state: BoardState; note: string | null } => {
    const a = attById.get(userId)
    const state = STATE_FROM_ATTENDANCE[a?.status ?? 'PENDING']
    let note: string | null = null
    if (state === 'PARTIAL' && a) {
      if (a.expected_arrival_at) note = `${fmtTime(a.expected_arrival_at)} 합류`
      else if (a.expected_leave_at) note = `${fmtTime(a.expected_leave_at)} 퇴장`
    }
    return { state, note }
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
      return { ...base, jobCode: null, jobName: null, name: null, state: 'EMPTY', note: null }
    }
    const code = r.job_code ?? (r.member_user_id ? memberById.get(r.member_user_id)?.main_job ?? null : null)
    const jobName = code ? jobByCode.get(code)?.name_ko ?? null : null
    if (r.substitute_name || !r.member_user_id) {
      return { ...base, jobCode: code, jobName, name: r.substitute_name, state: 'SUB', note: null }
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
