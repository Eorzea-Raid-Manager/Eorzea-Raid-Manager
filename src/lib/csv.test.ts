import { describe, expect, it } from 'vitest'
import { buildCsv, csvCell, lootCsv, raidCsv } from './csv'
import type { LootRecord, RaidAttempt, RaidProgress } from '@/types/db'

describe('csvCell', () => {
  it('쉼표·따옴표·줄바꿈은 따옴표로 감싼다', () => {
    expect(csvCell('a,b')).toBe('"a,b"')
    expect(csvCell('말 "인용"')).toBe('"말 ""인용"""')
    expect(csvCell('한\n줄')).toBe('"한\n줄"')
  })
  it('null과 숫자는 그대로 처리한다', () => {
    expect(csvCell(null)).toBe('')
    expect(csvCell(3)).toBe('3')
    expect(csvCell('-5')).toBe('-5')
  })
  it('수식으로 읽힐 문자열은 앞에 작은따옴표를 붙인다', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)")
    expect(csvCell('@cmd')).toBe("'@cmd")
    expect(csvCell('+1 보너스')).toBe("'+1 보너스")
  })
})

describe('buildCsv', () => {
  it('BOM과 CRLF로 만든다', () => {
    const out = buildCsv(['가', '나'], [['1', '2']])
    expect(out.startsWith('﻿가,나\r\n1,2\r\n')).toBe(true)
  })
})

const loot = (o: Partial<LootRecord>): LootRecord => ({
  id: 'l', party_id: 'p', raid_progress_id: null, floor: 2, item_name: '영웅 머리', slot: 'HEAD', recipient_user_id: 'u', recipient_name: '서늬',
  obtained_on: '2026-12-01', note: null, acquired_via: 'PURCHASE', job_code: 'DRK', item_icon: null, delivered_at: '2026-12-02T00:00:00Z', delivered_by: 'u', created_at: '', ...o,
})

describe('lootCsv', () => {
  it('한글 라벨과 지급 상태로 내보낸다', () => {
    const out = lootCsv([loot({}), loot({ delivered_at: null, job_code: null })], () => '암흑기사', () => '')
    const lines = out.trim().split('\r\n')
    expect(lines[0]).toContain('지급 상태')
    expect(lines[1]).toBe('﻿'.length ? lines[1] : '')
    expect(lines[1]).toContain('2026-12-01,영웅 머리,머리,구매,서늬,암흑기사,,2,지급 완료,2026-12-02,')
    expect(lines[2]).toContain('대기')
  })
})

describe('raidCsv', () => {
  it('전멸·클리어 횟수를 센다', () => {
    const r = { id: 'r', raid_name: '절 알렉산더', floor: null, status: 'PROGRESS', current_progress: '3페이즈', target_progress: null, cleared_at: null, notes: null } as RaidProgress
    const a = (n: number, result: 'WIPE' | 'CLEAR') => ({ raid_progress_id: 'r', attempt_no: n, result } as RaidAttempt)
    const out = raidCsv([r], [a(1, 'WIPE'), a(2, 'WIPE'), a(3, 'CLEAR')])
    expect(out).toContain('절 알렉산더,,진행 중,3페이즈,,2,1,,')
  })
})
