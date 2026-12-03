import { Link, useParams } from 'react-router'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { buttonClass } from '@/components/ui/Button'
import { NOTICE_CATEGORY_LABEL, NOTICE_CATEGORY_TONE } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { useNotice } from './api'
import { splitLinks } from './links'
import { NoticeLayout } from './NoticeLayout'

export function NoticeDetailPage() {
  const { noticeId = '' } = useParams()
  const q = useNotice(noticeId)
  return (
    <NoticeLayout>
      <Link to="/notices" className="text-sm">← 공지사항</Link>
      <div className="mt-6">
        {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> : !q.data ? (
          <EmptyState title="공지를 찾을 수 없어요" description="삭제됐거나 공개되지 않은 공지예요."
            action={<Link to="/notices" className={buttonClass('secondary')}>목록으로</Link>} />
        ) : (
          <article>
            <p className="flex items-center gap-2"><Badge tone={NOTICE_CATEGORY_TONE[q.data.category]}>{NOTICE_CATEGORY_LABEL[q.data.category]}</Badge></p>
            <h1 className="mt-3 text-2xl font-bold">{q.data.title}</h1>
            <p className="mt-2 text-xs tabular-nums text-muted">{formatSeoul(q.data.created_at, 'yyyy.MM.dd HH:mm')}</p>
            <div className="mt-8 whitespace-pre-line break-words text-sm leading-relaxed">
              {splitLinks(q.data.body).map((p, i) => p.href
                ? <a key={i} href={p.href} target="_blank" rel="noopener noreferrer">{p.text}</a>
                : <span key={i}>{p.text}</span>)}
            </div>
          </article>
        )}
      </div>
    </NoticeLayout>
  )
}
