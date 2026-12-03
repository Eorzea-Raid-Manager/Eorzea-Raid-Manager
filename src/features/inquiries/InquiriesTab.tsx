import { useState } from 'react'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button } from '@/components/ui/Button'
import { SelectInput, TextArea } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { INQUIRY_STATUS_LABEL, INQUIRY_STATUS_TEXT, INQUIRY_TYPE_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { InquiryStatus } from '@/types/db'
import { useAdminInquiries, useAdminInquiry, useCleanupCount, useReplyInquiry, useRunCleanup } from './api'
import { Thread } from './Thread'

const FILTERS: Array<[InquiryStatus | null, string]> = [['OPEN', '접수'], ['REVIEWING', '확인중'], ['ANSWERED', '답변 완료'], ['CLOSED', '종료'], [null, '전체']]
const REPLY_STATUS: InquiryStatus[] = ['ANSWERED', 'REVIEWING', 'CLOSED']

function Reply({ id, onDone }: { id: string; onDone: () => void }) {
  const reply = useReplyInquiry(id)
  const toast = useToast()
  const [body, setBody] = useState('')
  const [status, setStatus] = useState<InquiryStatus>('ANSWERED')
  return (
    <form className="flex flex-col gap-3 border-t border-elevated pt-5"
      onSubmit={async (e) => {
        e.preventDefault()
        try { await reply.mutateAsync({ body, status }); toast.success(body.trim() ? '답변을 보냈어요.' : '상태를 바꿨어요.'); setBody(''); onDone() }
        catch (err) { toast.error(toUserMessage(err)) }
      }}>
      <TextArea label="답변" rows={4} value={body} maxLength={2000} onChange={(e) => setBody(e.target.value)}
        hint="비워 두고 보내면 상태만 바뀌어요. 답변을 보내면 문의한 사람에게 알림이 가요." />
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-40"><SelectInput label="처리 후 상태" value={status} onChange={(e) => setStatus(e.target.value as InquiryStatus)}>
          {REPLY_STATUS.map((s) => <option key={s} value={s}>{INQUIRY_STATUS_LABEL[s]}</option>)}
        </SelectInput></div>
        <Button type="submit" loading={reply.isPending}>{body.trim() ? '답변 보내기' : '상태 바꾸기'}</Button>
      </div>
    </form>
  )
}

function Cleanup() {
  const count = useCleanupCount(true)
  const run = useRunCleanup()
  const toast = useToast()
  if (!count.data) return null
  return (
    <p className="flex flex-wrap items-center gap-3 border border-warn px-4 py-3 text-sm">
      지워진 문의의 첨부 파일 <span className="font-mono tabular-nums">{count.data}</span>개가 저장소에 남아 있어요.
      <Button size="sm" variant="secondary" loading={run.isPending}
        onClick={() => run.mutate(undefined, { onSuccess: (n) => toast.success(`${n}개를 지웠어요.`), onError: (e) => toast.error(toUserMessage(e)) })}>지금 정리</Button>
    </p>
  )
}

/** 운영 관리: 문의 목록, 답변, 첨부 파일 정리 */
export function InquiriesTab() {
  const [status, setStatus] = useState<InquiryStatus | null>('OPEN')
  const [selected, setSelected] = useState<string | null>(null)
  const list = useAdminInquiries(status)
  const one = useAdminInquiry(selected)
  const ctx = one.data?.inquiry.context

  return (
    <section className="flex flex-col gap-5">
      <Cleanup />
      <div className="flex flex-wrap gap-5 text-sm" role="group" aria-label="상태 보기">
        {FILTERS.map(([s, label]) => (
          <button key={label} type="button" aria-pressed={status === s} onClick={() => { setStatus(s); setSelected(null) }}
            className={cn('min-h-9 cursor-pointer', status === s ? 'font-bold text-gold' : 'text-muted hover:text-ink')}>{label}</button>
        ))}
        {list.data && <span className="ml-auto self-center text-xs text-muted">{list.data.total}건</span>}
      </div>
      <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0">
          {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorNotice error={list.error} onRetry={() => list.refetch()} /> : !list.data?.rows.length ? (
            <EmptyState title="문의가 없어요" description="이 상태의 문의가 없어요." />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] border-collapse text-sm">
                <thead><tr className="border-y border-elevated text-left text-muted">
                  <th className="py-2.5 pr-3 font-medium">접수일</th><th className="px-3 py-2.5 font-medium">유형</th>
                  <th className="px-3 py-2.5 font-medium">제목</th><th className="px-3 py-2.5 font-medium">작성자</th><th className="py-2.5 pl-3 font-medium">상태</th>
                </tr></thead>
                <tbody>
                  {list.data.rows.map((r) => (
                    <tr key={r.id} className={cn('border-b border-elevated', r.id === selected && 'bg-surface')}>
                      <td className="whitespace-nowrap py-3 pr-3 font-mono tabular-nums">{formatSeoul(r.created_at, 'MM.dd HH:mm')}</td>
                      <td className="whitespace-nowrap px-3 py-3">{INQUIRY_TYPE_LABEL[r.type]}</td>
                      <td className="px-3 py-3">
                        <button type="button" onClick={() => setSelected(r.id)} className={cn('cursor-pointer text-left', r.id === selected ? 'font-medium text-gold' : 'text-ink')}>{r.title}</button>
                        {Number(r.attachment_count) > 0 && <span className="ml-2 text-xs text-muted">첨부 {r.attachment_count}</span>}
                      </td>
                      <td className="px-3 py-3 text-muted">{r.nickname ?? '탈퇴한 사용자'}</td>
                      <td className={cn('whitespace-nowrap py-3 pl-3', INQUIRY_STATUS_TEXT[r.status])}>{INQUIRY_STATUS_LABEL[r.status]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <aside className="min-w-0 border-elevated lg:border-l lg:pl-8" aria-live="polite">
          {!selected ? <p className="text-sm text-muted">문의를 고르면 내용과 첨부가 보여요.</p>
            : one.isLoading ? <LoadingBlock /> : one.error || !one.data ? <ErrorNotice error={one.error ?? new Error('inquiry not found')} onRetry={() => one.refetch()} /> : (
              <div className="flex flex-col gap-6">
                <Thread data={one.data} extra={ctx && (ctx.url || ctx.agent) ? (
                  <dl className="grid grid-cols-[4.5rem_1fr] gap-x-3 gap-y-1 border-y border-elevated py-3 text-xs">
                    {ctx.url && <><dt className="text-muted">화면</dt><dd className="break-all font-mono">{ctx.url}</dd></>}
                    {ctx.agent && <><dt className="text-muted">브라우저</dt><dd className="break-all">{ctx.agent}</dd></>}
                  </dl>
                ) : null} />
                <Reply key={selected} id={selected} onDone={() => undefined} />
              </div>
            )}
        </aside>
      </div>
    </section>
  )
}
