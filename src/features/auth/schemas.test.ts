import { describe, expect, it } from 'vitest'
import { signupSchema } from './schemas'

const valid = { nickname: '은빛서리', email: 'a@example.com', password: 'password1', passwordConfirm: 'password1', agree: true }

describe('signupSchema', () => {
  it('올바른 입력은 통과한다', () => {
    expect(signupSchema.safeParse(valid).success).toBe(true)
  })
  it('닉네임 길이, 이메일 형식, 비밀번호 길이를 검사한다', () => {
    expect(signupSchema.safeParse({ ...valid, nickname: '가' }).success).toBe(false)
    expect(signupSchema.safeParse({ ...valid, nickname: '가'.repeat(21) }).success).toBe(false)
    expect(signupSchema.safeParse({ ...valid, email: 'nope' }).success).toBe(false)
    expect(signupSchema.safeParse({ ...valid, password: 'short', passwordConfirm: 'short' }).success).toBe(false)
  })
  it('약관에 동의하지 않으면 동의 칸에 오류를 표시한다', () => {
    const r = signupSchema.safeParse({ ...valid, agree: false })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].path).toEqual(['agree'])
  })
  it('비밀번호 확인이 다르면 확인 칸에 오류를 표시한다', () => {
    const r = signupSchema.safeParse({ ...valid, passwordConfirm: 'different1' })
    expect(r.success).toBe(false)
    if (!r.success) expect(r.error.issues[0].path).toEqual(['passwordConfirm'])
  })
})
