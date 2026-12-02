import { describe, expect, it } from 'vitest'
import { extractInviteToken } from './invite'

const token = '0123456789abcdef0123456789abcdef'

describe('extractInviteToken', () => {
  it('토큰만 입력해도 인식한다', () => {
    expect(extractInviteToken(token)).toBe(token)
  })
  it('초대 링크 전체에서 토큰을 꺼낸다', () => {
    expect(extractInviteToken(`https://example.com/invite/${token}?x=1`)).toBe(token)
  })
  it('대문자와 공백이 섞여도 처리한다', () => {
    expect(extractInviteToken(`  ${token.toUpperCase()} `)).toBe(token)
  })
  it('형식이 맞지 않으면 null을 반환한다', () => {
    expect(extractInviteToken('hello')).toBeNull()
    expect(extractInviteToken('')).toBeNull()
  })
})
