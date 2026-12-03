import { useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { NOTICE_CATEGORY_LABEL, NOTICE_CATEGORY_TONE } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { NOTICE_PAGE, useNotices } from './api'
import { NoticeLayout } from './NoticeLayout'

/** 서비스 공지사항 목록. 로그인하지 않아도 볼 수 있어요. */
export function NoticesPage() {
  const [page, setPage] = useState(0)
  const q = useNotices(page)
  const pages = Math.max(1, Math.ceil((q.data?.total ?? 0) / NOTICE_PAGE))

  return (
    <NoticeLayout>
      <h1 className="text-2xl font-bold">공지사항</h1>
      <p className="mt-2 text-sm text-muted">서비스 점검, 새 기능, 약관 변경 같은 소식을 전해요.</p>
      <div className="mt-8">
        {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> :
          !q.data?.rows.length ? <EmptyState title="아직 공지가 없어요" description="새 소식이 생기면 여기에 올라와요." /> : (
            <ul className="border-t border-elevated">
              {q.data.rows.map((n) => (
                <li key={n.id} className="border-b border-elevated">
                  <Link to={`/notices/${n.id}`} className="block py-4 text-ink hover:bg-elevated/40">
                    <p className="flex flex-wrap items-center gap-2">
                      <Badge tone={NOTICE_CATEGORY_TONE[n.category]}>{NOTICE_CATEGORY_LABEL[n.category]}</Badge>
                      {n.is_pinned && <span className="text-xs text-gold">고정</span>}
                      <span className="font-medium">{n.title}</span>
                    </p>
                    <p className="mt-1.5 line-clamp-1 text-sm text-muted">{n.excerpt}</p>
                    <p className="mt-1 text-xs tabular-nums text-muted">{formatSeoul(n.created_at, 'yyyy.MM.dd')}</p>
                  </Link>
                </li>
              ))}
            </ul>
          )}
      </div>
      {pages > 1 && (
        <div className="mt-6 flex items-center justify-center gap-4 text-sm">
          <Button size="sm" variant="secondary" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>이전</Button>
          <span className="tabular-nums text-muted">{page + 1} / {pages}</span>
          <Button size="sm" variant="secondary" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>다음</Button>
        </div>
      )}
    </NoticeLayout>
  )
}
