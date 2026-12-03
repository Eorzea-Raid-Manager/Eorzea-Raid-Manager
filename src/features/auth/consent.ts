import type { User } from '@supabase/supabase-js'

/** 소셜 로그인으로 처음 들어온 사용자는 이용약관 동의를 받기 전까지 앱을 쓸 수 없습니다. (이메일 가입은 가입 화면에서 동의를 받아요.) */
export function needsTermsConsent(user: User | null | undefined): boolean {
  if (!user) return false
  const provider = user.app_metadata?.provider
  if (!provider || provider === 'email') return false
  return !user.user_metadata?.terms_agreed_at
}

/** 비밀번호로 로그인하는 계정인가 (이메일 가입). 소셜 계정은 비밀번호를 바꿀 수 없어요. */
export function hasPasswordLogin(user: User | null | undefined): boolean {
  const providers = user?.app_metadata?.providers
  return Array.isArray(providers) ? providers.includes('email') : user?.app_metadata?.provider === 'email'
}

export const PROVIDER_LABEL: Record<string, string> = { kakao: '카카오' }
