import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'

const COOLDOWN = 60

/** 인증 메일 다시 보내기. 연속으로 누르지 못하게 60초 기다리게 합니다. */
export function ResendVerification({ email }: { email: string }) {
  const [wait, setWait] = useState(0)
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)

  useEffect(() => {
    if (wait <= 0) return
    const t = setTimeout(() => setWait((w) => w - 1), 1000)
    return () => clearTimeout(t)
  }, [wait])

  const send = async () => {
    setBusy(true)
    setNote(null)
    const { error } = await supabase.auth.resend({
      type: 'signup',
      email,
      options: { emailRedirectTo: `${window.location.origin}/login` },
    })
    setBusy(false)
    if (error) {
      setNote({ ok: false, text: toUserMessage(error) })
      return
    }
    setWait(COOLDOWN)
    setNote({ ok: true, text: '인증 메일을 다시 보냈어요. 스팸함도 확인해 주세요.' })
  }

  return (
    <div className="flex flex-col items-start gap-2">
      <Button variant="secondary" size="sm" loading={busy} disabled={wait > 0} onClick={send}>
        {wait > 0 ? `${wait}초 뒤 다시 보내기` : '인증 메일 다시 보내기'}
      </Button>
      {note && <p role="status" className={note.ok ? 'text-xs text-ok' : 'text-xs text-danger'}>{note.text}</p>}
    </div>
  )
}
