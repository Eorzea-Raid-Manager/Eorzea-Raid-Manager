import { useState } from 'react'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Checkbox, SelectInput, TextArea, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { NOTICE_CATEGORY_LABEL, NOTICE_CATEGORY_TONE } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import type { AdminNotice, NoticeCategory } from '@/types/db'
import { useAdminNotices, useDeleteNotice, useSaveNotice } from './api'

type Draft = { id: string | null; category: NoticeCategory; title: string; body: string; pinned: boolean; published: boolean }
const EMPTY: Draft = { id: null, category: 'NOTICE', title: '', body: '', pinned: false, published: true }
const fromNotice = (n: AdminNotice): Draft => ({ id: n.id, category: n.category, title: n.title, body: n.body, pinned: n.is_pinned, published: n.is_published })

/** 운영 관리: 서비스 공지 작성·수정·삭제 */
export function NoticesTab() {
  const q = useAdminNotices(true)
  const save = useSaveNotice()
  const del = useDeleteNotice()
  const toast = useToast()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [toDelete, setToDelete] = useState<AdminNotice | null>(null)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    if (!draft) return
    if (!draft.title.trim()) return setError('제목을 입력해 주세요.')
    if (!draft.body.trim()) return setError('내용을 입력해 주세요.')
    setError(null)
    try {
      await save.mutateAsync(draft)
      toast.success(draft.id ? '공지를 고쳤어요.' : '공지를 올렸어요.')
      setDraft(null)
    } catch (e) { setError(toUserMessage(e)) }
  }

  return (
    <section className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">
          고정한 공지가 가장 위에 오고, 최신 고정 공지는 모든 사용자 화면 위쪽에 띠로 나와요. 숨기면 목록에서 사라져요.
        </p>
        {!draft && <Button onClick={() => { setDraft(EMPTY); setError(null) }}>공지 쓰기</Button>}
      </div>

      {draft && (
        <form onSubmit={(e) => { e.preventDefault(); void submit() }} className="flex max-w-2xl flex-col gap-4 border border-elevated bg-surface p-5">
          <SelectInput label="분류" value={draft.category} onChange={(e) => setDraft({ ...draft, category: e.target.value as NoticeCategory })}>
            {(Object.keys(NOTICE_CATEGORY_LABEL) as NoticeCategory[]).map((c) => <option key={c} value={c}>{NOTICE_CATEGORY_LABEL[c]}</option>)}
          </SelectInput>
          <TextInput label="제목" value={draft.title} maxLength={100} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          <TextArea label="내용" rows={8} value={draft.body} maxLength={5000} hint="줄바꿈과 http(s) 링크만 지원해요."
            onChange={(e) => setDraft({ ...draft, body: e.target.value })} />
          <div className="flex flex-wrap gap-x-6">
            <Checkbox label="상단에 고정" checked={draft.pinned} onChange={(e) => setDraft({ ...draft, pinned: e.target.checked })} />
            <Checkbox label="공개" checked={draft.published} onChange={(e) => setDraft({ ...draft, published: e.target.checked })} />
          </div>
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex gap-2">
            <Button type="submit" loading={save.isPending}>{draft.id ? '저장' : '올리기'}</Button>
            <Button variant="secondary" onClick={() => setDraft(null)}>취소</Button>
          </div>
        </form>
      )}

      {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> :
        !q.data?.length ? <EmptyState title="올린 공지가 없어요" description="첫 공지를 써 보세요." /> : (
          <ul className="border-t border-elevated">
            {q.data.map((n) => (
              <li key={n.id} className="flex flex-wrap items-center gap-3 border-b border-elevated py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2 text-sm">
                    <Badge tone={NOTICE_CATEGORY_TONE[n.category]}>{NOTICE_CATEGORY_LABEL[n.category]}</Badge>
                    {n.is_pinned && <span className="text-xs text-gold">고정</span>}
                    {!n.is_published && <Badge tone="muted">숨김</Badge>}
                    <span className="font-medium">{n.title}</span>
                  </p>
                  <p className="mt-1 text-xs tabular-nums text-muted">{formatSeoul(n.created_at, 'yyyy.MM.dd HH:mm')}</p>
                </div>
                <Button size="sm" variant="secondary" onClick={() => { setDraft(fromNotice(n)); setError(null) }}>수정</Button>
                <Button size="sm" variant="danger" onClick={() => setToDelete(n)}>삭제</Button>
              </li>
            ))}
          </ul>
        )}

      <ConfirmDialog open={!!toDelete} title="공지를 삭제할까요?" confirmLabel="삭제" danger loading={del.isPending}
        onCancel={() => setToDelete(null)}
        onConfirm={async () => {
          if (!toDelete) return
          try { await del.mutateAsync(toDelete.id); toast.success('삭제했어요.') } catch (e) { toast.error(toUserMessage(e)) }
          setToDelete(null)
        }}>
        <p className="text-sm text-muted">"{toDelete?.title}" 공지가 완전히 지워져요. 지우지 않고 목록에서만 빼려면 공개를 끄세요.</p>
      </ConfirmDialog>
    </section>
  )
}
