import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button, buttonClass } from '@/components/ui/Button'
import { TextArea } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { INQUIRY_STATUS_LABEL, INQUIRY_STATUS_TEXT, INQUIRY_TYPE_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useAddInquiryMessage, useMyInquiries, useMyInquiry } from './api'
import { Thread } from './Thread'

function Detail({ id }: { id: string }) {
  const q = useMyInquiry(id)
  const add = useAddInquiryMessage(id)
  const toast = useToast()
  const [text, setText] = useState('')
  if (q.isLoading) return <LoadingBlock />
  if (q.error || !q.data) return <ErrorNotice error={q.error ?? new Error('inquiry not found')} onRetry={() => q.refetch()} />
  const closed = q.data.inquiry.status === 'CLOSED'
  return (
    <div className="flex flex-col gap-8">
      <Thread data={q.data} />
      {closed ? <p className="text-sm text-muted">종료된 문의예요. 더 필요한 내용은 새 문의로 남겨 주세요.</p> : (
        <form className="flex max-w-prose flex-col gap-3 border-t border-elevated pt-5"
          onSubmit={async (e) => {
            e.preventDefault()
            if (!text.trim()) return
            try { await add.mutateAsync(text.trim()); setText(''); toast.success('보냈어요.') } catch (err) { toast.error(toUserMessage(err)) }
          }}>
          <TextArea label="이어서 쓰기" rows={3} value={text} maxLength={2000} onChange={(e) => setText(e.target.value)} />
          <div><Button type="submit" variant="secondary" size="sm" loading={add.isPending} disabled={!text.trim()}>보내기</Button></div>
        </form>
      )}
    </div>
  )
}

/** 내 문의: 목록과 상세. 좁은 화면에서는 한 번에 하나만 보여 줍니다. */
export function InquiriesPage() {
  const { inquiryId } = useParams()
  const list = useMyInquiries()
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="내 문의" actions={<Link to="/inquiries/new" className={buttonClass('secondary')}>새 문의 쓰기</Link>} />
      {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorNotice error={list.error} onRetry={() => list.refetch()} /> : !list.data?.length ? (
        <EmptyState title="보낸 문의가 없어요" description="궁금한 점이나 고장 난 곳이 있으면 알려 주세요."
          action={<Link to="/inquiries/new" className={buttonClass('primary')}>문의하기</Link>} />
      ) : (
        <div className="grid gap-8 md:grid-cols-[19rem_1fr]">
          <ul className={cn('border-t border-elevated', inquiryId && 'max-md:hidden')}>
            {list.data.map((i) => (
              <li key={i.id} className="border-b border-elevated">
                <Link to={`/inquiries/${i.id}`} aria-current={i.id === inquiryId ? 'page' : undefined}
                  className={cn('flex flex-col gap-1 px-1 py-3.5 text-ink hover:bg-surface', i.id === inquiryId && 'bg-surface')}>
                  <span className="flex justify-between gap-2 text-xs">
                    <span className="text-muted">{INQUIRY_TYPE_LABEL[i.type]}</span>
                    <span className={INQUIRY_STATUS_TEXT[i.status]}>{INQUIRY_STATUS_LABEL[i.status]}</span>
                  </span>
                  <span className={cn('leading-snug', i.id === inquiryId && 'text-gold')}>{i.title}</span>
                  <span className="font-mono text-xs tabular-nums text-muted">{formatSeoul(i.created_at, 'MM.dd HH:mm')}</span>
                </Link>
              </li>
            ))}
          </ul>
          <div className={cn('min-w-0', !inquiryId && 'max-md:hidden')}>
            {inquiryId ? (
              <>
                <Link to="/inquiries" className="mb-5 inline-block text-sm md:hidden">← 목록</Link>
                <Detail key={inquiryId} id={inquiryId} />
              </>
            ) : <p className="text-sm text-muted">왼쪽에서 문의를 고르면 답변을 볼 수 있어요.</p>}
          </div>
        </div>
      )}
    </div>
  )
}
