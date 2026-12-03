import type { ReactNode } from 'react'
import { INQUIRY_STATUS_LABEL, INQUIRY_STATUS_TEXT, INQUIRY_TYPE_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { InquiryDetail } from '@/types/db'
import { useSignedUrl } from './api'
import { formatBytes } from './files'

function Attachment({ path, name, size }: { path: string; name: string; size: number }) {
  const url = useSignedUrl(path)
  return (
    <li className="flex items-baseline gap-3 text-sm">
      {url.data
        ? <a href={url.data} target="_blank" rel="noopener noreferrer" className="border-b border-elevated pb-0.5">{name}</a>
        : <span className="text-muted">{name}{url.isError && ' (열 수 없어요)'}</span>}
      <span className="font-mono text-xs tabular-nums text-muted">{formatBytes(size)}</span>
    </li>
  )
}

/** 문의 한 건: 본문, 첨부, 주고받은 글. 사용자 화면과 운영자 화면이 함께 씁니다. */
export function Thread({ data, extra }: { data: InquiryDetail; extra?: ReactNode }) {
  const { inquiry: q, messages, attachments } = data
  return (
    <article className="flex flex-col gap-6">
      <header className="flex flex-col gap-1.5">
        <p className="text-xs text-muted">
          {INQUIRY_TYPE_LABEL[q.type]}{q.nickname && ` · ${q.nickname}`} · <span className="font-mono tabular-nums">{formatSeoul(q.created_at, 'MM.dd HH:mm')}</span>
          {' · '}<span className={INQUIRY_STATUS_TEXT[q.status]}>{INQUIRY_STATUS_LABEL[q.status]}</span>
        </p>
        <h2 className="text-xl font-bold leading-snug">{q.title}</h2>
      </header>
      <p className="max-w-prose whitespace-pre-line break-words text-sm leading-relaxed">{q.body}</p>
      {attachments.length > 0 && (
        <ul className="flex flex-col gap-1.5">{attachments.map((a) => <Attachment key={a.id} path={a.path} name={a.file_name} size={a.size_bytes} />)}</ul>
      )}
      {extra}
      {messages.map((m) => (
        <section key={m.id} className="flex max-w-prose flex-col gap-1.5 border-t border-elevated pt-5">
          <p className={cn('text-xs', m.is_staff ? 'text-ok' : 'text-muted')}>
            {m.is_staff ? '운영자 답변' : '이어서 쓴 글'} · <span className="font-mono tabular-nums">{formatSeoul(m.created_at, 'MM.dd HH:mm')}</span>
          </p>
          <p className="whitespace-pre-line break-words text-sm leading-relaxed">{m.body}</p>
        </section>
      ))}
    </article>
  )
}
