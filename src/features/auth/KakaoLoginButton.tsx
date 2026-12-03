import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ENABLE_KAKAO_LOGIN } from '@/lib/config'
import { supabase } from '@/lib/supabase'

/** 카카오로 시작하기. 환경 변수로 켠 배포에서만 보입니다. */
export function KakaoLoginButton({ label = '카카오로 시작하기' }: { label?: string }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  if (!ENABLE_KAKAO_LOGIN) return null

  const start = async () => {
    setBusy(true); setError(null)
    // 돌아오는 곳은 /login: 로그인 상태를 감지해 원래 가려던 화면(초대 링크 등)으로 보내 줍니다.
    const { error: e } = await supabase.auth.signInWithOAuth({
      provider: 'kakao',
      options: { redirectTo: `${window.location.origin}/login`, scopes: 'profile_nickname' },
    })
    if (e) { setBusy(false); setError('카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.') }
  }

  return (
    <div className="flex flex-col gap-2">
      <Button onClick={start} loading={busy} className="!bg-[#FEE500] !text-[#191919] hover:!bg-[#F5DC00]">{label}</Button>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
    </div>
  )
}

export function OrDivider() {
  if (!ENABLE_KAKAO_LOGIN) return null
  return (
    <div className="my-2 flex items-center gap-3 text-xs text-muted" aria-hidden>
      <span className="h-px flex-1 bg-elevated" />또는<span className="h-px flex-1 bg-elevated" />
    </div>
  )
}
