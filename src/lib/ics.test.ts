import { describe, expect, it } from 'vitest'
import { buildIcs, escapeIcs, foldLine } from './ics'

describe('ics', () => {
  it('특수문자를 이스케이프한다', () => {
    expect(escapeIcs('a,b;c\nd\\')).toBe(String.raw`a\,b\;c\nd\\`)
  })
  it('UTC 시각으로 변환한다 (KST 20:00 = 11:00Z)', () => {
    const ics = buildIcs([{ id: 'x', title: '영식', start: '2030-01-07T11:00:00Z', end: '2030-01-07T14:00:00Z' }], 'c', new Date('2030-01-01T00:00:00Z'))
    expect(ics).toContain('DTSTART:20300107T110000Z')
    expect(ics).toContain('DTEND:20300107T140000Z')
    expect(ics).toContain('STATUS:CONFIRMED')
    expect(ics.endsWith('\r\n')).toBe(true)
  })
  it('취소된 일정은 표시한다', () => {
    const ics = buildIcs([{ id: 'x', title: '영식', start: '2030-01-07T11:00:00Z', end: '2030-01-07T14:00:00Z', cancelled: true }])
    expect(ics).toContain('SUMMARY:[취소] 영식')
    expect(ics).toContain('STATUS:CANCELLED')
  })
  it('긴 줄은 75바이트로 접고 한글을 깨지 않는다', () => {
    const folded = foldLine('DESCRIPTION:' + '가'.repeat(60))
    const enc = new TextEncoder()
    for (const l of folded.split('\r\n ')) expect(enc.encode(l).length).toBeLessThanOrEqual(75)
    expect(folded.replace(/\r\n /g, '')).toBe('DESCRIPTION:' + '가'.repeat(60))
  })
})
