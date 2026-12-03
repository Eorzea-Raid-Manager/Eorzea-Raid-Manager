import { describe, expect, it } from 'vitest'
import { splitLinks } from './links'

describe('splitLinks', () => {
  it('주소가 없으면 한 조각이다', () => {
    expect(splitLinks('점검 안내')).toEqual([{ text: '점검 안내' }])
  })
  it('주소를 링크 조각으로 나눈다', () => {
    expect(splitLinks('자세히: https://example.com/a?b=1 참고')).toEqual([
      { text: '자세히: ' }, { text: 'https://example.com/a?b=1', href: 'https://example.com/a?b=1' }, { text: ' 참고' },
    ])
  })
  it('문장 끝의 마침표와 괄호는 주소에서 뺀다', () => {
    expect(splitLinks('(https://example.com).')).toEqual([
      { text: '(' }, { text: 'https://example.com', href: 'https://example.com' }, { text: ').' },
    ])
  })
  it('http(s)가 아닌 주소는 링크로 만들지 않는다', () => {
    expect(splitLinks('javascript:alert(1) ftp://x.com')).toEqual([{ text: 'javascript:alert(1) ftp://x.com' }])
  })
  it('빈 문자열은 조각이 없다', () => {
    expect(splitLinks('')).toEqual([])
  })
})
