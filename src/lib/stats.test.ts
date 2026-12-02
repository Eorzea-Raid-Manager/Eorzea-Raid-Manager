import { describe, expect, it } from 'vitest'
import { attemptSummary, formatRate, overallRate } from './stats'

describe('stats', () => {
  it('비율 표기', () => {
    expect(formatRate(0.875)).toBe('88%')
    expect(formatRate(null)).toBe('-')
    expect(formatRate(0)).toBe('0%')
  })
  it('대상이 없으면 평균도 없다', () => {
    expect(overallRate(0, 0)).toBeNull()
    expect(overallRate(3, 4)).toBe(0.75)
  })
  it('트라이 요약', () => {
    expect(attemptSummary([{ result: 'WIPE' }, { result: 'WIPE' }, { result: 'CLEAR' }])).toEqual({ total: 3, wipes: 2, clearedAt: 3 })
    expect(attemptSummary([])).toEqual({ total: 0, wipes: 0, clearedAt: null })
  })
})
