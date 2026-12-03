import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Checkbox } from '@/components/ui/Fields'
import { toUserMessage } from '@/lib/errors'
import { takePostLoginPath } from '@/lib/invite'
import { supabase } from '@/lib/supabase'

/** 소셜 로그인으로 처음 들어온 사용자가 이용약관·개인정보 처리방침에 동의하는 화면 */
export function AgreePage() {
  const [checked, setChecked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from

  const submit = async () => {
    if (!checked) return setError('이용약관과 개인정보 처리방침에 동의해 주세요.')
    setBusy(true); setError(null)
    const { error: e } = await supabase.auth.updateUser({ data: { terms_agreed_at: new Date().toISOString() } })
    if (e) { setBusy(false); return setError(toUserMessage(e)) }
    navigate(from && from.startsWith('/') && !from.startsWith('//') && from !== '/agree' ? from : takePostLoginPath() ?? '/', { replace: true })
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-6 py-12">
      <h1 className="text-2xl font-bold">거의 다 됐어요</h1>
      <p className="mt-3 text-sm leading-relaxed text-muted">서비스를 쓰기 전에 약관을 확인하고 동의해 주세요. 카카오에서는 닉네임만 받아 오고, 이메일은 받지 않아요.</p>
      <div className="mt-6 flex flex-col gap-1.5">
        <Checkbox checked={checked} onChange={(e) => setChecked(e.target.checked)}
          label={<><Link to="/terms" target="_blank">이용약관</Link>과 <Link to="/privacy" target="_blank">개인정보 처리방침</Link>에 동의해요.</>} />
        {error && <p role="alert" className="text-xs text-danger">{error}</p>}
      </div>
      <div className="mt-6 flex items-center gap-4">
        <Button onClick={submit} loading={busy}>동의하고 시작하기</Button>
        <button type="button" className="cursor-pointer text-sm text-muted underline" onClick={async () => { await supabase.auth.signOut(); navigate('/', { replace: true }) }}>동의하지 않아요</button>
      </div>
    </main>
  )
}
