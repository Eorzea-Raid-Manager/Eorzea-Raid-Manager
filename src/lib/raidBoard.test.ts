import { describe, expect, it } from 'vitest'
import type { PartyMember, RosterAssignment } from '@/types/db'
import { buildBoardRows, summarizeBoard, timeLeft } from './raidBoard'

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
