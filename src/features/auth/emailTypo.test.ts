import { describe, expect, it } from 'vitest'
import { suggestEmail } from './emailTypo'

describe('suggestEmail', () => {
  it('글자를 맞바꾼 도메인을 고쳐 준다', () => {
    expect(suggestEmail('a@gamil.com')).toBe('a@gmail.com')
  })
  it('최상위 도메인 오타를 고쳐 준다', () => {
    expect(suggestEmail('a@naver.con')).toBe('a@naver.com')
    expect(suggestEmail('a@daum.nett')).toBe('a@daum.net')
  })
  it('이미 맞는 주소와 낯선 도메인은 건드리지 않는다', () => {
    expect(suggestEmail('a@gmail.com')).toBeNull()
    expect(suggestEmail('a@company.co.kr')).toBeNull()
  })
  it('대소문자를 구분하지 않고, 아이디 부분은 그대로 둔다', () => {
    expect(suggestEmail('Han.Gil@GAMIL.com')).toBe('Han.Gil@gmail.com')
  })
  it('형식이 덜 된 입력은 무시한다', () => {
    expect(suggestEmail('')).toBeNull()
    expect(suggestEmail('abc')).toBeNull()
    expect(suggestEmail('a@')).toBeNull()
  })
})
