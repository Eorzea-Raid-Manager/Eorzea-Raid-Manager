import type { User } from '@supabase/supabase-js'
import { describe, expect, it } from 'vitest'
import { hasPasswordLogin, needsTermsConsent } from './consent'

const user = (app: Record<string, unknown>, meta: Record<string, unknown> = {}) =>
  ({ id: 'u', app_metadata: app, user_metadata: meta }) as unknown as User

describe('needsTermsConsent', () => {
  it('로그인하지 않았으면 필요 없다', () => expect(needsTermsConsent(null)).toBe(false))
  it('이메일 가입자는 가입 화면에서 동의했으므로 필요 없다', () => expect(needsTermsConsent(user({ provider: 'email' }))).toBe(false))
  it('카카오로 처음 들어오면 필요하다', () => expect(needsTermsConsent(user({ provider: 'kakao' }))).toBe(true))
  it('동의한 카카오 사용자는 필요 없다', () => expect(needsTermsConsent(user({ provider: 'kakao' }, { terms_agreed_at: '2026-12-03T00:00:00Z' }))).toBe(false))
})

describe('hasPasswordLogin', () => {
  it('이메일 가입자는 비밀번호를 쓴다', () => expect(hasPasswordLogin(user({ provider: 'email', providers: ['email'] }))).toBe(true))
  it('카카오 계정은 쓰지 않는다', () => expect(hasPasswordLogin(user({ provider: 'kakao', providers: ['kakao'] }))).toBe(false))
  it('providers가 없으면 provider로 판단한다', () => expect(hasPasswordLogin(user({ provider: 'email' }))).toBe(true))
})
