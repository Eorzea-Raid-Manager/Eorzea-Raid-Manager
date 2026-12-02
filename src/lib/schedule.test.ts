import { describe, expect, it } from 'vitest'
import type { PartyMember } from '@/types/db'
import {
  addDays, addMonths, attendanceCounts, dayKey, findConflicts, isAttendanceClosed, isoToKstInput,
  isoWeekday, kstInputToIso, monthGrid, startOfWeekKey, suggestSubstitutes,
} from './schedule'

describe('한국 시간 변환', () => {
  it('입력값(KST)을 UTC ISO로 바꾸고 되돌린다', () => {
    expect(kstInputToIso('2030-01-07T20:00')).toBe('2030-01-07T11:00:00.000Z')
    expect(isoToKstInput('2030-01-07T11:00:00.000Z')).toBe('2030-01-07T20:00')
  })
  it('자정 직전 시각도 한국 날짜로 계산한다', () => {
    expect(dayKey('2030-01-07T15:30:00Z')).toBe('2030-01-08')
  })
})

describe('날짜 계산', () => {
  it('월 달력은 일요일 시작 6주', () => {
    const g = monthGrid('2030-01-15')
    expect(g).toHaveLength(42)
    expect(g[0]).toBe('2029-12-30') // 일요일
    expect(g.includes('2030-01-31')).toBe(true)
  })
  it('주 시작, 월 이동, ISO 요일', () => {
    expect(startOfWeekKey('2030-01-09')).toBe('2030-01-06')
    expect(addMonths('2030-01-31', 1)).toBe('2030-02-01')
    expect(addDays('2030-03-01', -1)).toBe('2030-02-28')
    expect(isoWeekday('2030-01-07')).toBe(1)
    expect(isoWeekday('2030-01-06')).toBe(7)
  })
})

describe('겹침 감지', () => {
  const s = (id: string, a: string, b: string, cancelled = false) => ({ id, start_at: a, end_at: b, is_cancelled: cancelled })
  it('시간이 겹치는 일정만 찾는다', () => {
    const c = findConflicts([
      s('a', '2030-01-07T11:00:00Z', '2030-01-07T14:00:00Z'),
      s('b', '2030-01-07T13:00:00Z', '2030-01-07T15:00:00Z'),
      s('c', '2030-01-07T14:00:00Z', '2030-01-07T16:00:00Z'), // a와 딱 붙음: 겹치지 않음
    ])
    expect(c.get('a')).toEqual(['b'])
    expect(c.get('b')?.sort()).toEqual(['a', 'c'])
    expect(c.get('c')).toEqual(['b'])
  })
  it('취소된 일정은 무시한다', () => {
    const c = findConflicts([
      s('a', '2030-01-07T11:00:00Z', '2030-01-07T14:00:00Z'),
      s('b', '2030-01-07T12:00:00Z', '2030-01-07T15:00:00Z', true),
    ])
    expect(c.size).toBe(0)
  })
})

describe('참석 집계', () => {
  it('응답 없는 공대원은 미응답', () => {
    const counts = attendanceCounts(['1', '2', '3', '4'], [
      { user_id: '1', status: 'AVAILABLE' }, { user_id: '2', status: 'UNAVAILABLE' }, { user_id: '9', status: 'AVAILABLE' },
    ])
    expect(counts).toEqual({ AVAILABLE: 1, PARTIAL: 0, UNAVAILABLE: 1, PENDING: 2 })
  })
  it('마감 판정', () => {
    const now = new Date('2030-01-07T00:00:00Z')
    expect(isAttendanceClosed(null, now)).toBe(false)
    expect(isAttendanceClosed('2030-01-06T00:00:00Z', now)).toBe(true)
    expect(isAttendanceClosed('2030-01-08T00:00:00Z', now)).toBe(false)
  })
})

describe('대타 후보', () => {
  const jobs = [{ code: 'PLD', role: 'TANK' as const }, { code: 'WAR', role: 'TANK' as const }, { code: 'WHM', role: 'HEALER' as const }, { code: 'BLM', role: 'MAGICAL_RANGED' as const }]
  const m = (id: string, main: string | null, sub: string | null, joined: string): PartyMember => ({
    id, party_id: 'p', user_id: id, role: 'MEMBER', main_job: main, sub_job: sub, joined_at: joined, profiles: null,
  })
  const members = [m('a', 'PLD', null, '1'), m('b', 'WHM', 'WAR', '2'), m('c', 'BLM', null, '3'), m('d', 'WAR', null, '4'), m('e', 'PLD', null, '5')]

  it('같은 역할만, 불참자와 배치된 사람은 제외', () => {
    const r = suggestSubstitutes('TANK', members, [{ user_id: 'e', status: 'UNAVAILABLE' }], ['a'], jobs)
    expect(r.map((x) => x.member.user_id)).toEqual(['d', 'b'])
  })
  it('참석 응답한 사람이 먼저, 그다음 주직업 일치', () => {
    const r = suggestSubstitutes('TANK', members, [{ user_id: 'b', status: 'AVAILABLE' }], [], jobs)
    expect(r.map((x) => x.member.user_id)).toEqual(['b', 'a', 'd', 'e'])
    expect(r[0].matchedBy).toBe('sub')
    expect(r[0].jobCode).toBe('WAR')
  })
  it('딜러 자리는 딜러 직업 보유자', () => {
    expect(suggestSubstitutes('DPS', members, [], [], jobs).map((x) => x.member.user_id)).toEqual(['c'])
  })
})
