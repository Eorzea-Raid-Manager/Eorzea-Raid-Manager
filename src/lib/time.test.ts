import { describe, expect, it } from 'vitest'
import { formatSeoul } from './time'

describe('formatSeoul', () => {
  it('UTC 시각을 서울(UTC+9) 기준으로 표시한다', () => {
    expect(formatSeoul('2026-12-05T12:00:00Z')).toBe('2026-12-05 21:00')
  })
  it('날짜가 넘어가는 경우도 서울 기준으로 계산한다', () => {
    expect(formatSeoul('2026-12-05T16:30:00Z', 'M월 d일 HH:mm')).toBe('12월 6일 01:30')
  })
})
