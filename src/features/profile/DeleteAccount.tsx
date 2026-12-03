import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { TextInput } from '@/components/ui/Fields'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'

/** 본인 탈퇴: 닉네임을 직접 입력해야 실행됩니다. 성공하면 로그아웃되어 첫 화면으로 돌아갑니다. */
export function DeleteAccount({ nickname }: { nickname: string }) {
  const [open, setOpen] = useState(false)
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const close = () => { setOpen(false); setTyped(''); setError(null) }
  const submit = async () => {
    if (typed.trim() !== nickname) return setError('입력한 닉네임이 일치하지 않아요.')
    setBusy(true); setError(null)
    // 탈퇴하면 로그인 정보가 사라지므로, 문의 첨부 파일 목록은 미리 받아 둡니다.
    const { data: u } = await supabase.auth.getUser()
    const uid = u.user?.id
    const files = uid ? (await supabase.storage.from('inquiries').list(uid, { limit: 100 })).data ?? [] : []
    const { error: e } = await supabase.rpc('delete_my_account', { p_confirm: typed.trim() })
    if (e) { setBusy(false); return setError(toUserMessage(e)) }
    // 실패해도 탈퇴는 끝난 상태예요. 남은 파일은 운영자 정리 목록에 올라가 지워져요.
    if (uid && files.length) await supabase.storage.from('inquiries').remove(files.map((f) => `${uid}/${f.name}`)).catch(() => undefined)
    await supabase.auth.signOut()
    window.location.assign('/')
  }

  return (
    <section aria-labelledby="del-title" className="border-t border-elevated pt-8">
      <h2 id="del-title" className="text-lg font-bold">계정 탈퇴</h2>
      <p className="mt-2 max-w-md text-sm leading-relaxed text-muted">
        계정과 프로필, 공대 소속, 참석 응답, 알림, 보낸 문의와 첨부 파일이 모두 삭제되고 되돌릴 수 없어요. 다른 공대원이 있는 공대의 공대장이라면 먼저 공대장을 넘겨야 해요. 혼자 있는 공대는 함께 삭제돼요.
      </p>
      <div className="mt-4"><Button variant="danger" onClick={() => setOpen(true)}>계정 탈퇴</Button></div>

      <ConfirmDialog open={open} title="정말 탈퇴할까요?" confirmLabel="탈퇴하기" danger loading={busy} onConfirm={submit} onCancel={close}>
        <div className="flex flex-col gap-4">
          <p>되돌릴 수 없어요. 확인을 위해 닉네임 <span className="text-ink">{nickname}</span>을 입력해 주세요.</p>
          <TextInput label="닉네임" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
        </div>
      </ConfirmDialog>
    </section>
  )
}
