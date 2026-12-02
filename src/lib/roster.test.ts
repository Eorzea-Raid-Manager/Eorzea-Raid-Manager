import { describe, expect, it } from 'vitest'
import type { PartyMember, PositionKind } from '@/types/db'
import { blankItem, clearPosition, jobFor, placeMember, rosterCompleteness, rosterToText, sameDraft, toDraft, toPayload } from './roster'

const jobs = [{ code: 'PLD', role: 'TANK' as const }, { code: 'WHM', role: 'HEALER' as const }, { code: 'BLM', role: 'MAGICAL_RANGED' as const }]
const m = (id: string, main: string | null, sub: string | null = null): PartyMember => ({
  id, party_id: 'p', user_id: id, role: 'MEMBER', main_job: main, sub_job: sub, joined_at: id, profiles: null,
})
const members = [m('a', 'PLD'), m('b', 'WHM'), m('c', 'BLM', 'PLD')]
const codes = ['MT', 'ST', 'H1', 'H2', 'D1', 'D2', 'D3', 'D4']
const kindOf = (pos: string): PositionKind => (pos.startsWith('H') ? 'HEALER' : pos === 'MT' || pos === 'ST' ? 'TANK' : 'DPS')
const ctx = { kindOf, members, jobs }
const empty = () => codes.map(blankItem)

describe('로스터 편집 로직', () => {
  it('빈 자리에 놓으면 그 자리에 맞는 직업이 자동 선택된다', () => {
    const d = placeMember(empty(), 'c', 'ST', ctx)
    expect(d.find((x) => x.position_code === 'ST')).toMatchObject({ member_user_id: 'c', job_code: 'PLD' }) // 부직업이 탱커
  })
  it('이미 배치된 사람을 다른 자리로 옮기면 맞바꾼다', () => {
    let d = placeMember(empty(), 'a', 'MT', ctx)
    d = placeMember(d, 'b', 'H1', ctx)
    d = placeMember(d, 'a', 'H1', ctx) // a(MT) → H1 자리, b와 맞바꿈
    expect(d.find((x) => x.position_code === 'H1')?.member_user_id).toBe('a')
    expect(d.find((x) => x.position_code === 'MT')?.member_user_id).toBe('b')
    expect(d.find((x) => x.position_code === 'MT')?.job_code).toBe('WHM')
  })
  it('빈 자리로 옮기면 원래 자리는 비워진다', () => {
    let d = placeMember(empty(), 'a', 'MT', ctx)
    d = placeMember(d, 'a', 'ST', ctx)
    expect(d.find((x) => x.position_code === 'MT')?.member_user_id).toBeNull()
    expect(d.find((x) => x.position_code === 'ST')?.member_user_id).toBe('a')
  })
  it('같은 자리에 다시 놓아도 변하지 않고, 대타 표시를 줄 수 있다', () => {
    const d = placeMember(empty(), 'a', 'MT', ctx)
    expect(placeMember(d, 'a', 'MT', ctx)).toBe(d)
    const s = placeMember(empty(), 'b', 'H2', { ...ctx, substitute: true })
    expect(s.find((x) => x.position_code === 'H2')?.is_substitute).toBe(true)
  })
  it('저장용 변환: 빈 자리 제외, 외부 대타는 멤버 없이', () => {
    let d = placeMember(empty(), 'a', 'MT', ctx)
    d = d.map((x) => (x.position_code === 'D4' ? { ...x, substitute_name: ' 용사 ', member_user_id: 'b' } : x))
    const p = toPayload(d)
    expect(p).toHaveLength(2)
    expect(p[1]).toMatchObject({ position_code: 'D4', member_user_id: null, substitute_name: '용사', is_substitute: true })
  })
  it('서버 행 → 편집 배열, 변경 여부 비교', () => {
    const positions = codes.map((code) => ({ code }))
    const d = toDraft(positions, [{ schedule_id: 's', position_code: 'MT', member_user_id: 'a', job_code: 'PLD', is_substitute: false, substitute_name: null }])
    expect(d).toHaveLength(8)
    expect(sameDraft(d, d)).toBe(true)
    expect(sameDraft(d, clearPosition(d, 'MT'))).toBe(false)
    expect(rosterCompleteness(d)).toEqual({ filled: 1, total: 8 })
  })
  it('직업 자동 선택', () => {
    expect(jobFor('HEALER', m('x', 'PLD', 'WHM'), jobs)).toBe('WHM')
    expect(jobFor('DPS', m('x', 'PLD'), jobs)).toBeNull()
  })
})

describe('rosterToText', () => {
  const items = [
    { ...blankItem('MT'), member_user_id: 'a', job_code: 'PLD' },
    blankItem('ST'),
    { ...blankItem('H1'), substitute_name: '외부', is_substitute: true, job_code: 'WHM' },
  ]
  it('채워진 자리만 한 줄씩 적는다', () => {
    const t = rosterToText({ title: '영식 4층', startLabel: '12/5(토) 20:00' }, items, (id) => (id === 'a' ? '철수' : '?'), (c) => ({ PLD: '나이트', WHM: '백마도사' } as Record<string, string>)[c])
    expect(t).toBe('[영식 4층] 12/5(토) 20:00\nMT 철수 (나이트)\nH1 외부 (백마도사, 대타)')
  })
  it('비어 있으면 안내 문구를 넣는다', () => {
    expect(rosterToText({ title: 'x', startLabel: 'y' }, [blankItem('MT')], () => '', () => undefined)).toContain('아직 배치된 사람이 없어요')
  })
})
