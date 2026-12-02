import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button } from '@/components/ui/Button'
import { usePartyContext } from '@/features/parties/PartyContext'
import { AUDIT_ACTION_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { useAuditLogs } from './api'

/** 공대장 전용: 권한·일정·공대원 변경을 누가 했는지 시간순으로 보여 줍니다. */
export function AuditPage() {
  const { party, myRole } = usePartyContext()
  const q = useAuditLogs(party.id)
  if (myRole !== 'OWNER') return <EmptyState title="권한이 없어요" description="변경 기록은 공대장만 볼 수 있어요." />
  if (q.isLoading) return <LoadingBlock />
  if (q.error) return <ErrorNotice error={q.error} onRetry={() => q.refetch()} />

  const rows = q.data?.pages.flat() ?? []
  return (
    <div className="flex flex-col gap-4">
      <p className="text-sm text-muted">공대의 중요한 변경을 누가 했는지 기록해요. 최신순이에요.</p>
      {rows.length === 0 ? <EmptyState title="기록이 없어요" /> : (
        <ul className="divide-y divide-elevated border-y border-elevated">
          {rows.map((r) => (
            <li key={r.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 py-3 text-sm">
              <span className="w-full shrink-0 text-xs text-muted tabular-nums sm:w-28">{formatSeoul(r.created_at, 'M/d HH:mm')}</span>
              <span className="min-w-0 flex-1 basis-56">
                <span className="font-medium">{r.actor_nickname ?? '알 수 없음'}</span>
                <span className="text-muted"> · </span>
                {AUDIT_ACTION_LABEL[r.action] ?? r.action}
              </span>
            </li>
          ))}
        </ul>
      )}
      {q.hasNextPage && <Button variant="secondary" className="self-center" loading={q.isFetchingNextPage} onClick={() => q.fetchNextPage()}>더 보기</Button>}
    </div>
  )
}
