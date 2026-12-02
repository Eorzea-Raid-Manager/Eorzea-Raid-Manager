import { useState, type FormEvent } from 'react'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Checkbox, TextArea, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { usePartyContext } from '@/features/parties/PartyContext'
import { toUserMessage } from '@/lib/errors'
import { can } from '@/lib/permissions'
import { formatSeoul } from '@/lib/time'
import type { Announcement } from '@/types/db'
import { ReportDialog } from '@/features/reports/ReportDialog'
import { useAnnouncements, useDeleteAnnouncement, usePinAnnouncement, useSaveAnnouncement } from './api'

type Draft = { id: string | null; title: string; body: string; pinned: boolean }

export function AnnouncementsPage() {
  const { party, myRole, permissions } = usePartyContext()
  const canWrite = can(myRole, permissions, 'ANNOUNCE') && !party.archived_at
  const list = useAnnouncements(party.id)
  const [draft, setDraft] = useState<Draft | null>(null)

  if (list.isLoading) return <LoadingBlock />
  if (list.error) return <ErrorNotice error={list.error} onRetry={() => list.refetch()} />
  const rows = list.data ?? []

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">공대원 모두에게 보이는 공지예요. 고정은 3개까지 가능해요.</p>
        {canWrite && !draft && <Button size="sm" onClick={() => setDraft({ id: null, title: '', body: '', pinned: false })}>공지 작성</Button>}
      </div>
      {draft && <Editor partyId={party.id} initial={draft} onClose={() => setDraft(null)} />}
      {rows.length === 0 && !draft
        ? <EmptyState title="공지가 없어요" description={canWrite ? '공지 작성으로 공대원에게 알릴 내용을 남겨 보세요.' : undefined} />
        : <ul className="divide-y divide-elevated border-y border-elevated">
            {rows.map((a) => <Item key={a.id} a={a} partyId={party.id} canWrite={canWrite}
              onEdit={() => setDraft({ id: a.id, title: a.title, body: a.body, pinned: a.is_pinned })} />)}
          </ul>}
    </div>
  )
}

function Item({ a, partyId, canWrite, onEdit }: { a: Announcement; partyId: string; canWrite: boolean; onEdit: () => void }) {
  const pin = usePinAnnouncement(partyId)
  const del = useDeleteAnnouncement(partyId)
  const toast = useToast()
  const [confirm, setConfirm] = useState(false)
  const [report, setReport] = useState(false)

  const togglePin = async () => {
    try { await pin.mutateAsync({ id: a.id, pinned: !a.is_pinned }) } catch (e) { toast.error(toUserMessage(e)) }
  }
  const remove = async () => {
    try { await del.mutateAsync(a.id); setConfirm(false); toast.success('삭제했어요.') } catch (e) { toast.error(toUserMessage(e)) }
  }

  return (
    <li className="flex flex-col gap-2 py-4">
      <div className="flex flex-wrap items-center gap-2">
        {a.is_pinned && <Badge tone="gold">고정</Badge>}
        <h3 className="font-bold">{a.title}</h3>
        <span className="text-xs text-muted">{formatSeoul(a.created_at, 'yyyy.M.d HH:mm')}</span>
      </div>
      <p className="whitespace-pre-wrap text-sm leading-relaxed">{a.body}</p>
      <div className="flex gap-1.5">
        {!canWrite && <Button size="sm" variant="ghost" onClick={() => setReport(true)}>신고</Button>}
      </div>
      <ReportDialog open={report} type="ANNOUNCEMENT" target={a.id} label={a.title} onClose={() => setReport(false)} />
      {canWrite && (
        <div className="flex gap-1.5">
          <Button size="sm" variant="secondary" loading={pin.isPending} onClick={togglePin}>{a.is_pinned ? '고정 해제' : '고정'}</Button>
          <Button size="sm" variant="secondary" onClick={onEdit}>수정</Button>
          <Button size="sm" variant="secondary" onClick={() => setConfirm(true)}>삭제</Button>
        </div>
      )}
      <ConfirmDialog open={confirm} title="공지를 삭제할까요?" danger confirmLabel="삭제" loading={del.isPending} onConfirm={remove} onCancel={() => setConfirm(false)} />
    </li>
  )
}

function Editor({ partyId, initial, onClose }: { partyId: string; initial: Draft; onClose: () => void }) {
  const save = useSaveAnnouncement(partyId)
  const toast = useToast()
  const [d, setD] = useState(initial)
  const [err, setErr] = useState<string | null>(null)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!d.title.trim() || !d.body.trim()) return setErr('제목과 내용을 입력해 주세요.')
    setErr(null)
    try { await save.mutateAsync(d); toast.success('저장했어요.'); onClose() } catch (e2) { toast.error(toUserMessage(e2)) }
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4 rounded-lg border border-elevated bg-surface p-4">
      <TextInput label="제목" value={d.title} maxLength={80} onChange={(e) => setD({ ...d, title: e.target.value })} />
      <TextArea label="내용" value={d.body} maxLength={5000} rows={6} onChange={(e) => setD({ ...d, body: e.target.value })} />
      <Checkbox label="상단에 고정" checked={d.pinned} onChange={(e) => setD({ ...d, pinned: e.target.checked })} />
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>취소</Button>
        <Button type="submit" loading={save.isPending}>저장</Button>
      </div>
    </form>
  )
}
