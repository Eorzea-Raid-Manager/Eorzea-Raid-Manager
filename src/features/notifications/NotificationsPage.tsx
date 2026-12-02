import { Link } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { cn } from '@/lib/utils'
import { formatSeoul } from '@/lib/time'
import { useMarkRead, useNotifications } from './api'

export function NotificationsPage() {
  const q = useNotifications()
  const mark = useMarkRead()
  const toast = useToast()
  const rows = q.data ?? []
  const unread = rows.filter((n) => !n.read_at).length
  const run = (id: string | null) => mark.mutate(id, { onError: (e) => toast.error(toUserMessage(e)) })

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="알림" description="최근 50개까지 보여요."
        actions={unread > 0 ? <Button size="sm" variant="secondary" loading={mark.isPending} onClick={() => run(null)}>모두 읽음</Button> : undefined} />
      {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> : rows.length === 0 ? (
        <EmptyState title="알림이 없어요" description="일정, 공지, 가입 신청 같은 소식이 여기에 쌓여요." />
      ) : (
        <ul className="divide-y divide-elevated border-y border-elevated">
          {rows.map((n) => {
            const body = (
              <>
                <span className={cn('mt-2 size-2 shrink-0 rounded-full', n.read_at ? 'bg-transparent' : 'bg-gold')} aria-hidden />
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm', n.read_at ? 'text-muted' : 'font-bold text-ink')}>
                    {!n.read_at && <span className="sr-only">안 읽음: </span>}{n.title}
                  </span>
                  {n.body && <span className="mt-0.5 block truncate text-sm text-muted">{n.body}</span>}
                </span>
                <span className="shrink-0 text-xs text-muted">{formatSeoul(n.created_at, 'M/d HH:mm')}</span>
              </>
            )
            const cls = 'flex min-h-14 w-full items-start gap-3 py-3 text-left'
            return (
              <li key={n.id}>
                {n.link
                  ? <Link to={n.link} className={cls} onClick={() => !n.read_at && run(n.id)}>{body}</Link>
                  : <button type="button" className={cn(cls, 'cursor-pointer')} onClick={() => !n.read_at && run(n.id)}>{body}</button>}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
