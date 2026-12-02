import { useEffect, useState, type ReactNode } from 'react'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SelectInput, TextInput } from '@/components/ui/Fields'
import { toUserMessage } from '@/lib/errors'

type Props = {
  open: boolean
  title: string
  confirmLabel: string
  danger?: boolean
  /** 정지 기간을 고르는 칸을 보여 줍니다. */
  withDays?: boolean
  /** 되돌리기 어려운 작업에서 이 이름을 그대로 입력해야 실행됩니다. */
  requireName?: string
  reasonLabel?: string
  placeholder?: string
  children?: ReactNode
  onSubmit: (reason: string, days: number | null) => Promise<void>
  onClose: () => void
}

const DAYS = [
  { value: '1', label: '1일' }, { value: '7', label: '7일' }, { value: '30', label: '30일' }, { value: '', label: '기간 없음(영구)' },
]

/** 사유를 받아 운영 작업을 실행하는 확인 창 (탈퇴·정지·신고 처리·공개 해제 공통) */
export function ReasonDialog({ open, title, confirmLabel, danger = true, withDays, requireName, reasonLabel = '사유', placeholder, children, onSubmit, onClose }: Props) {
  const [reason, setReason] = useState('')
  const [name, setName] = useState('')
  const [days, setDays] = useState('7')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => { if (open) { setReason(''); setName(''); setDays('7'); setError(null) } }, [open])

  const submit = async () => {
    if (reason.trim().length < 2) return setError('사유를 2자 이상 적어 주세요.')
    if (requireName && name.trim() !== requireName) return setError('닉네임이 일치하지 않아요.')
    setError(null)
    setBusy(true)
    try {
      await onSubmit(reason.trim(), withDays ? (days ? Number(days) : null) : null)
      onClose()
    } catch (e) {
      setError(toUserMessage(e))
    } finally {
      setBusy(false)
    }
  }

  return (
    <ConfirmDialog open={open} title={title} confirmLabel={confirmLabel} danger={danger} loading={busy} onConfirm={submit} onCancel={onClose}>
      <div className="flex flex-col gap-4">
        {children}
        {withDays && <SelectInput label="정지 기간" value={days} onChange={(e) => setDays(e.target.value)}>{DAYS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</SelectInput>}
        <TextInput label={reasonLabel} placeholder={placeholder} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
        {requireName && <TextInput label={`확인을 위해 닉네임 "${requireName}"을 입력하세요`} value={name} onChange={(e) => setName(e.target.value)} />}
        {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      </div>
    </ConfirmDialog>
  )
}
