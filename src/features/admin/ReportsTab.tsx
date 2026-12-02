import { useState } from 'react'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { SelectInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { REPORT_REASON_LABEL, REPORT_STATUS_LABEL, REPORT_TARGET_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import type { AdminReportRow, ReportStatus } from '@/types/db'
import { ADMIN_PAGE, useAdminReports, useHideParty, useSetReportStatus, useSetSuspension } from './api'
import { ReasonDialog } from './ReasonDialog'

type Action =
  | { kind: 'status'; report: AdminReportRow; status: ReportStatus }
  | { kind: 'suspend'; report: AdminReportRow }
  | { kind: 'hide'; report: AdminReportRow }

const STATUS_TONE = { OPEN: 'warn', REVIEWING: 'gold', RESOLVED: 'ok', DISMISSED: 'muted' } as const

export function ReportsTab() {
  const [filter, setFilter] = useState<ReportStatus | ''>('OPEN')
  const [page, setPage] = useState(0)
  const q = useAdminReports(filter || null, page)
  const [action, setAction] = useState<Action | null>(null)
  const setStatus = useSetReportStatus()
  const suspend = useSetSuspension()
  const hide = useHideParty()
  const toast = useToast()

  const total = q.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE))
  const r = action?.report

  return (
    <div className="flex flex-col gap-4">
      <div className="w-full sm:w-56">
        <SelectInput label="처리 상태" value={filter} onChange={(e) => { setFilter(e.target.value as ReportStatus | ''); setPage(0) }}>
          <option value="OPEN">접수</option><option value="REVIEWING">검토 중</option>
          <option value="RESOLVED">조치 완료</option><option value="DISMISSED">문제 없음</option><option value="">전체</option>
        </SelectInput>
      </div>

      {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> :
        q.data!.rows.length === 0 ? <EmptyState title="해당하는 신고가 없어요" /> : (
          <ul className={'divide-y divide-elevated border-y border-elevated ' + (q.isPlaceholderData ? 'opacity-60' : '')}>
            {q.data!.rows.map((x) => (
              <li key={x.id} className="flex flex-col gap-2 py-4 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone={STATUS_TONE[x.status]}>{REPORT_STATUS_LABEL[x.status]}</Badge>
                  <span className="font-medium">{REPORT_TARGET_LABEL[x.target_type]} · {x.target_label ?? '삭제됨'}</span>
                  {x.same_target_count > 1 && <span className="text-xs text-warn">같은 대상 신고 {x.same_target_count}건</span>}
                  {x.target_banned && <Badge tone="danger">정지 중</Badge>}
                  {x.party_is_public === false && <Badge tone="muted">비공개</Badge>}
                </div>
                <p>
                  <span className="text-muted">사유 </span>{REPORT_REASON_LABEL[x.reason]}
                  {x.detail && <span className="mt-1 block whitespace-pre-wrap break-words text-muted">{x.detail}</span>}
                </p>
                <p className="text-xs text-muted tabular-nums">
                  신고자 {x.reporter_nickname ?? '탈퇴한 사용자'}{x.party_name && ` · 공대 ${x.party_name}`} · {formatSeoul(x.created_at, 'M/d HH:mm')}
                </p>
                <div className="flex flex-wrap gap-2 pt-1">
                  {(x.status === 'OPEN' || x.status === 'REVIEWING') && <>
                    {x.status === 'OPEN' && <Button size="sm" variant="secondary" onClick={() => setAction({ kind: 'status', report: x, status: 'REVIEWING' })}>검토 중으로</Button>}
                    <Button size="sm" variant="secondary" onClick={() => setAction({ kind: 'status', report: x, status: 'RESOLVED' })}>조치 완료</Button>
                    <Button size="sm" variant="ghost" onClick={() => setAction({ kind: 'status', report: x, status: 'DISMISSED' })}>문제 없음</Button>
                  </>}
                  {x.target_user_id && !x.target_banned && <Button size="sm" variant="danger" onClick={() => setAction({ kind: 'suspend', report: x })}>계정 정지</Button>}
                  {x.party_is_public && <Button size="sm" variant="danger" onClick={() => setAction({ kind: 'hide', report: x })}>공개 해제</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>이전</Button>
          <span className="tabular-nums text-muted">{page + 1} / {pages}</span>
          <Button variant="secondary" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>다음</Button>
        </div>
      )}

      <ReasonDialog open={action?.kind === 'status'} danger={false} title={action?.kind === 'status' ? `신고를 “${REPORT_STATUS_LABEL[action.status]}”로 바꿀까요?` : ''}
        confirmLabel="저장" reasonLabel="처리 메모" placeholder="예: 경고 후 시정 확인"
        onSubmit={async (note) => { if (action?.kind === 'status') { await setStatus.mutateAsync({ report: action.report.id, status: action.status, note }); toast.success('신고 상태를 바꿨어요.') } }}
        onClose={() => setAction(null)}>
        <p>같은 대상에 대한 접수·검토 중 신고가 함께 바뀌어요.</p>
      </ReasonDialog>

      <ReasonDialog open={action?.kind === 'suspend'} withDays title="계정을 정지할까요?" confirmLabel="정지하기" placeholder="예: 반복적인 욕설"
        onSubmit={async (reason, days) => { if (r?.target_user_id) { await suspend.mutateAsync({ user: r.target_user_id, suspend: true, days, reason }); toast.success(`${r.target_label} 님을 정지했어요.`) } }}
        onClose={() => setAction(null)}>
        <p><span className="text-ink">{r?.target_label}</span> 님은 정지 기간 동안 로그인할 수 없어요. 이미 접속 중이면 최대 1시간 안에 풀려요.</p>
      </ReasonDialog>

      <ReasonDialog open={action?.kind === 'hide'} title="공대 공개를 해제할까요?" confirmLabel="공개 해제" placeholder="예: 광고성 소개글"
        onSubmit={async (reason) => { if (r?.target_id) { await hide.mutateAsync({ party: r.target_id, reason }); toast.success('공개를 해제했어요.') } }}
        onClose={() => setAction(null)}>
        <p><span className="text-ink">{r?.target_label}</span> 공대가 공대 찾기에서 사라져요. 공대원은 그대로 이용할 수 있어요.</p>
      </ReasonDialog>
    </div>
  )
}
