import { describe, expect, it } from 'vitest'
import type { PartyMember, RosterAssignment } from '@/types/db'
import { buildBoardRows, deadlineLabel, recentResponses, summarizeArrival, summarizeBoard, summarizeLoot, timeLeft, type BoardRow } from './raidBoard'

const positions = [{ code: 'MT', kind: 'TANK' }, { code: 'H1', kind: 'HEALER' }, { code: 'D1', kind: 'DPS' }, { code: 'D2', kind: 'DPS' }] as const
const jobs = [
  { code: 'PLD', name_ko: '나이트', role: 'TANK' }, { code: 'WHM', name_ko: '백마도사', role: 'HEALER' }, { code: 'MNK', name_ko: '몽크', role: 'MELEE' },
] as const
const member = (id: string, nick: string, main: string | null): PartyMember => ({
  id, party_id: 'p', user_id: id, role: 'MEMBER', main_job: main, sub_job: null, joined_at: '', profiles: { nickname: nick, avatar_path: null, character_name: null },
})
const members = [member('u1', '서늬', 'PLD'), member('u2', '세라', 'WHM'), member('u3', '도윤', 'MNK')]
const asg = (position_code: string, member_user_id: string | null, extra: Partial<RosterAssignment> = {}): RosterAssignment => ({
  schedule_id: 's', position_code, member_user_id, job_code: null, is_substitute: false, substitute_name: null, ...extra,
})
const base = { positions: [...positions], jobs: [...jobs], members, meId: 'u1', fmtTime: (iso: string) => iso.slice(11, 16) }

describe('buildBoardRows', () => {
  it('로스터 자리마다 응답 상태·직업·내 줄을 합친다', () => {
    const rows = buildBoardRows({
      ...base,
      roster: [asg('MT', 'u1'), asg('H1', 'u2'), asg('D1', 'u3', { job_code: 'MNK' }), asg('D2', null, { substitute_name: '외부 대타', is_substitute: true })],
      attendance: [
        { user_id: 'u1', status: 'AVAILABLE', expected_arrival_at: null, expected_leave_at: null },
        { user_id: 'u3', status: 'PARTIAL', expected_arrival_at: '2026-12-08T22:00:00', expected_leave_at: null },
      ],
    })
    expect(rows.map((r) => [r.slot, r.state])).toEqual([['MT', 'READY'], ['H1', 'PENDING'], ['D1', 'PARTIAL'], ['D2', 'SUB']])
    expect(rows[0]).toMatchObject({ name: '서늬', jobName: '나이트', me: true })
    expect(rows[2]!.note).toBe('22:00 합류')
    expect(rows[3]).toMatchObject({ name: '외부 대타', me: false })
  })

  it('비어 있는 자리는 EMPTY', () => {
    const rows = buildBoardRows({ ...base, roster: [asg('MT', 'u1')], attendance: [] })
    expect(rows.find((r) => r.slot === 'D2')).toMatchObject({ state: 'EMPTY', name: null })
  })

  it('로스터가 비어 있으면 공대원 전체를 응답과 함께 보여 준다', () => {
    const rows = buildBoardRows({ ...base, roster: [], attendance: [{ user_id: 'u2', status: 'UNAVAILABLE', expected_arrival_at: null, expected_leave_at: null }] })
    expect(rows).toHaveLength(3)
    expect(rows.find((r) => r.name === '세라')).toMatchObject({ slot: '—', kind: 'HEALER', state: 'ABSENT' })
  })
})

describe('summarizeBoard', () => {
  it('인원·역할별 확정 수·대기자를 센다', () => {
    const rows = buildBoardRows({
      ...base,
      roster: [asg('MT', 'u1'), asg('H1', 'u2'), asg('D1', 'u3')],
      attendance: [{ user_id: 'u1', status: 'AVAILABLE', expected_arrival_at: null, expected_leave_at: null }],
    })
    const s = summarizeBoard(rows)
    expect(s.ready).toBe(1)
    expect(s.count.PENDING).toBe(2)
    expect(s.kinds).toEqual([{ kind: 'TANK', ready: 1, total: 1 }, { kind: 'HEALER', ready: 0, total: 1 }, { kind: 'DPS', ready: 0, total: 2 }])
    expect(s.waiting).toEqual(['세라(H1)', '도윤(D1)'])
  })
})

describe('timeLeft', () => {
  const start = '2026-12-08T12:00:00Z'
  const end = '2026-12-08T15:00:00Z'
  it.each([
    ['2026-12-06T08:30:00Z', '2일 3시간'],
    ['2026-12-08T08:48:00Z', '3시간 12분'],
    ['2026-12-08T11:48:00Z', '12분'],
    ['2026-12-08T12:30:00Z', '진행 중'],
    ['2026-12-08T16:00:00Z', '종료'],
  ])('%s → %s', (now, expected) => expect(timeLeft(start, end, new Date(now).getTime())).toBe(expected))
})


const H = 3_600_000
const T0 = Date.UTC(2026, 11, 8, 12, 0) // 21:00 KST
const row = (key: string, state: BoardRow['state'], extra: Partial<BoardRow> = {}): BoardRow => ({
  key, slot: key, kind: 'DPS', jobCode: null, jobName: null, name: key, state, note: null, arrivalAt: null, leaveAt: null, me: false, ...extra,
})

describe('summarizeArrival', () => {
  const rows = [
    row('a', 'READY'), row('b', 'READY'), row('c', 'SUB'),
    row('late', 'PARTIAL', { arrivalAt: T0 + H }),
    row('early', 'PARTIAL', { leaveAt: T0 + 2.5 * H }),
    row('w', 'PENDING'), row('x', 'ABSENT'), row('e', 'EMPTY', { name: null }),
  ]
  it('세 시간 일정을 한 시간씩 3칸으로 나눠 확정 인원을 센다', () => {
    const s = summarizeArrival(rows, T0, T0 + 3 * H)
    expect(s.slots).toHaveLength(3)
    // 21시: a,b,c + early(퇴장 전) / 22시: + late / 23시: late만 추가, early는 23:30 퇴장이라 제외
    expect(s.slots.map((x) => x.count)).toEqual([4, 5, 4])
  })
  it('부분 참석은 막대 위치로, 최대 인원은 불참·빈 자리를 뺀 수로 계산한다', () => {
    const s = summarizeArrival(rows, T0, T0 + 3 * H)
    expect(s.bars.map((b) => [b.name, +b.from.toFixed(2), +b.to.toFixed(2)])).toEqual([['late', 0.33, 1], ['early', 0, 0.83]])
    expect(s.max).toBe(6)
    expect(s.total).toBe(8)
  })
  it('시간을 적지 않은 부분 참석은 구간에 세고 시간 미정으로 표시한다', () => {
    const s = summarizeArrival([row('p', 'PARTIAL')], T0, T0 + 2 * H)
    expect(s.slots.map((x) => x.count)).toEqual([1, 1])
    expect(s.bars[0]).toMatchObject({ unknown: true, from: 0, to: 1 })
  })
  it('아주 긴 일정도 6칸을 넘지 않는다', () => {
    expect(summarizeArrival([row('a', 'READY')], T0, T0 + 20 * H).slots).toHaveLength(6)
  })
})

describe('summarizeLoot', () => {
  it('이번 주 기록 중 지급·대기 건수를 센다', () => {
    const r = summarizeLoot([
      { obtained_on: '2026-12-01', delivered_at: null },          // 지난주: 제외
      { obtained_on: '2026-12-07', delivered_at: '2026-12-07T10:00:00Z' },
      { obtained_on: '2026-12-08', delivered_at: null },
      { obtained_on: '2026-12-09', delivered_at: null },
    ], '2026-12-07')
    expect(r).toEqual({ total: 3, delivered: 1, pending: 2 })
  })
})

describe('deadlineLabel', () => {
  const fmt = (iso: string, pattern: string) => {
    const d = new Date(new Date(iso).getTime() + 9 * H)
    const p = (n: number) => String(n).padStart(2, '0')
    const map: Record<string, string> = {
      'yyyy-MM-dd': `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}`,
      'HH:mm': `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`, 'MM.dd': `${p(d.getUTCMonth() + 1)}.${p(d.getUTCDate())}`,
    }
    return map[pattern]!
  }
  const now = Date.UTC(2026, 11, 8, 3, 0) // 12.08 12:00 KST
  it('오늘·내일·그 밖의 날짜를 구분한다', () => {
    expect(deadlineLabel('2026-12-08T14:59:00Z', '2026-12-08', '2026-12-09', fmt, now)).toBe('오늘 23:59')
    expect(deadlineLabel('2026-12-09T09:00:00Z', '2026-12-08', '2026-12-09', fmt, now)).toBe('내일 18:00')
    expect(deadlineLabel('2026-12-12T12:00:00Z', '2026-12-08', '2026-12-09', fmt, now)).toBe('12.12 21:00')
  })
  it('없으면 마감 없음, 지났으면 마감됨', () => {
    expect(deadlineLabel(null, '2026-12-08', '2026-12-09', fmt, now)).toBe('마감 없음')
    expect(deadlineLabel('2026-12-08T01:00:00Z', '2026-12-08', '2026-12-09', fmt, now)).toBe('마감됨')
  })
})

describe('recentResponses', () => {
  const hist = [
    { id: 'h1', user_id: 'u1', from_status: 'PENDING', to_status: 'AVAILABLE', changed_at: '2026-12-04T14:12:00Z' },
    { id: 'h2', user_id: 'u2', from_status: 'PENDING', to_status: 'PARTIAL', changed_at: '2026-12-04T13:40:00Z' },
    { id: 'h3', user_id: 'u3', from_status: 'PENDING', to_status: 'UNAVAILABLE', changed_at: '2026-12-04T12:05:00Z' },
    { id: 'h4', user_id: 'u1', from_status: 'PENDING', to_status: 'PENDING', changed_at: '2026-12-03T00:00:00Z' },
    { id: 'h5', user_id: 'gone', from_status: 'PENDING', to_status: 'AVAILABLE', changed_at: '2026-12-05T00:00:00Z' },
  ] as const
  const att = [
    { user_id: 'u2', status: 'PARTIAL', expected_arrival_at: '2026-12-08T22:00:00', expected_leave_at: null, reason: null },
    { user_id: 'u3', status: 'UNAVAILABLE', expected_arrival_at: null, expected_leave_at: null, reason: ' 출장 ' },
  ] as const
  it('최근 3건을 최신순으로, 공대에 없는 사람은 빼고, 시간·사유를 덧붙인다', () => {
    const r = recentResponses([...hist], members, [...att], (iso) => iso.slice(11, 16))
    expect(r.map((x) => [x.name, x.to, x.note])).toEqual([['서늬', 'AVAILABLE', null], ['세라', 'PARTIAL', '22:00 합류'], ['도윤', 'UNAVAILABLE', '출장']])
  })
})
