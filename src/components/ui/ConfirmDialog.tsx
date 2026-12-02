import { useEffect, useRef, type ReactNode } from 'react'
import { Button } from './Button'

type Props = {
  open: boolean
  title: string
  children?: ReactNode
  confirmLabel?: string
  danger?: boolean
  loading?: boolean
  confirmDisabled?: boolean
  onConfirm: () => void
  onCancel: () => void
}

/** 삭제·위임처럼 되돌리기 어려운 작업 전에 확인을 받는 대화상자 (네이티브 <dialog> 사용) */
export function ConfirmDialog({ open, title, children, confirmLabel = '확인', danger = false, loading = false, confirmDisabled = false, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  }, [open])

  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onCancel() }}
      className="m-auto w-[min(92vw,26rem)] rounded-lg border border-elevated bg-surface p-6 text-ink backdrop:bg-black/60">
      <h2 className="text-lg font-bold">{title}</h2>
      {children && <div className="mt-2 text-sm leading-relaxed text-muted">{children}</div>}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onCancel} disabled={loading}>취소</Button>
        <Button variant={danger ? 'danger' : 'primary'} onClick={onConfirm} loading={loading} disabled={confirmDisabled}>{confirmLabel}</Button>
      </div>
    </dialog>
  )
}
