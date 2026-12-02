import { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/Button'
import { TextArea } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { REPORT_REASON_LABEL } from '@/lib/labels'
import type { ReportReason, ReportTarget } from '@/types/db'
import { useSubmitReport } from './api'

const REASONS = Object.keys(REPORT_REASON_LABEL) as ReportReason[]

type Props = { open: boolean; type: ReportTarget; target: string; label: string; onClose: () => void }

/** 신고 사유를 고르는 대화상자. 신고자 신원은 피신고자에게 공개되지 않습니다. */
export function ReportDialog({ open, type, target, label, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const submit = useSubmitReport()
  const toast = useToast()
  const [reason, setReason] = useState<ReportReason | null>(null)
  const [detail, setDetail] = useState('')

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (open && !d.open) { setReason(null); setDetail(''); d.showModal() }
    if (!open && d.open) d.close()
  }, [open])

  const send = async () => {
    if (!reason) return
    try {
      await submit.mutateAsync({ type, target, reason, detail })
      toast.success('신고를 접수했어요. 검토 후 조치할게요.')
      onClose()
    } catch (e) {
      const dup = e && typeof e === 'object' && 'code' in e && (e as { code?: string }).code === '23505'
      toast.error(dup ? '이미 신고한 대상이에요. 검토가 끝나면 다시 신고할 수 있어요.' : toUserMessage(e))
    }
  }

  return (
    <dialog ref={ref} onCancel={(e) => { e.preventDefault(); onClose() }}
      className="m-auto w-[min(92vw,28rem)] rounded-lg border border-elevated bg-surface p-6 text-ink backdrop:bg-black/60">
      <h2 className="text-lg font-bold">신고하기</h2>
      <p className="mt-1 text-sm text-muted">대상: {label}. 신고한 사람은 상대에게 알려지지 않아요.</p>
      <fieldset className="mt-4 flex flex-col">
        <legend className="sr-only">신고 사유</legend>
        {REASONS.map((r) => (
          <label key={r} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="radio" name="report-reason" checked={reason === r} onChange={() => setReason(r)} />
            {REPORT_REASON_LABEL[r]}
          </label>
        ))}
      </fieldset>
      {reason && (
        <div className="mt-3">
          <TextArea label={reason === 'OTHER' ? '설명 (필수)' : '설명 (선택)'} rows={3} maxLength={500} value={detail}
            onChange={(e) => setDetail(e.target.value)} />
        </div>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose} disabled={submit.isPending}>취소</Button>
        <Button variant="danger" onClick={send} loading={submit.isPending} disabled={!reason || (reason === 'OTHER' && !detail.trim())}>신고</Button>
      </div>
    </dialog>
  )
}
