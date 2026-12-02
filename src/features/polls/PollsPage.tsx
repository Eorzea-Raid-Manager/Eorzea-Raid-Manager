import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { TextArea, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { usePartyContext } from '@/features/parties/PartyContext'
import { toUserMessage } from '@/lib/errors'
import { can } from '@/lib/permissions'
import { addDays, kstInputToIso, todayKey } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import type { PollStatus } from '@/types/db'
import { useCreatePoll, usePolls } from './api'

const STATUS: Record<PollStatus, { label: string; tone: 'ok' | 'gold' | 'muted' }> = {
  OPEN: { label: '투표 중', tone: 'ok' }, CLOSED: { label: '마감', tone: 'muted' }, CONFIRMED: { label: '확정', tone: 'gold' },
}

type Row = { date: string; start: string; end: string }

export function PollsPage() {
  const { party, myRole, permissions } = usePartyContext()
  const polls = usePolls(party.id)
  const [creating, setCreating] = useState(false)
  const canEdit = can(myRole, permissions, 'SCHEDULE_EDIT') && !party.archived_at

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-xl text-sm leading-relaxed text-muted">후보 시간을 올리면 공대원이 가능한 시간을 골라요. 가장 많이 맞는 시간을 일정으로 확정할 수 있어요.</p>
        {canEdit && !creating && <Button onClick={() => setCreating(true)}>투표 만들기</Button>}
      </div>

      {creating && <CreateForm partyId={party.id} onDone={() => setCreating(false)} />}

      {polls.isLoading ? <LoadingBlock /> : polls.error ? <ErrorNotice error={polls.error} onRetry={() => polls.refetch()} /> :
        polls.data!.length === 0 ? <EmptyState title="아직 투표가 없어요" description={canEdit ? '후보 시간을 두세 개 올려 보세요.' : '공대장이 투표를 올리면 여기에 보여요.'} /> : (
          <ul className="divide-y divide-elevated border-y border-elevated">
            {polls.data!.map((p) => (
              <li key={p.id}>
                <Link to={`/parties/${party.id}/polls/${p.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-4 text-ink">
                  <Badge tone={STATUS[p.status].tone}>{STATUS[p.status].label}</Badge>
                  <span className="min-w-0 flex-1 basis-48 font-medium">{p.title}</span>
                  <span className="text-xs text-muted tabular-nums">{formatSeoul(p.created_at, 'M/d')} 등록</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
    </div>
  )
}

function CreateForm({ partyId, onDone }: { partyId: string; onDone: () => void }) {
  const toast = useToast()
  const navigate = useNavigate()
  const create = useCreatePoll(partyId)
  const tomorrow = addDays(todayKey(), 1)
  const [title, setTitle] = useState('')
  const [note, setNote] = useState('')
  const [rows, setRows] = useState<Row[]>([{ date: tomorrow, start: '21:00', end: '23:59' }, { date: addDays(tomorrow, 2), start: '21:00', end: '23:59' }])
  const [error, setError] = useState<string | null>(null)

  const setRow = (i: number, patch: Partial<Row>) => setRows((r) => r.map((x, j) => (j === i ? { ...x, ...patch } : x)))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return setError('투표 제목을 입력해 주세요.')
    if (rows.some((r) => !r.date || !r.start || !r.end)) return setError('모든 후보의 날짜와 시간을 입력해 주세요.')
    const options = rows.map((r) => {
      const endDate = r.end > r.start ? r.date : addDays(r.date, 1)
      return { start: kstInputToIso(`${r.date}T${r.start}`), end: kstInputToIso(`${endDate}T${r.end}`) }
    })
    if (new Set(options.map((o) => o.start)).size !== options.length) return setError('같은 시작 시간의 후보가 있어요.')
    if (options.some((o) => new Date(o.start) <= new Date())) return setError('지난 시간은 후보로 올릴 수 없어요.')
    setError(null)
    try {
      const id = await create.mutateAsync({ title: title.trim(), note: note.trim(), options })
      toast.success('투표를 올렸어요. 공대원에게 알림이 가요.')
      onDone()
      navigate(`/parties/${partyId}/polls/${id}`)
    } catch (err) {
      setError(toUserMessage(err))
    }
  }

  return (
    <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-4 border border-elevated bg-surface p-5">
      <TextInput label="제목" placeholder="예: 다음 주 영웅 4층 진행" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} />
      <TextArea label="메모(선택)" maxLength={300} rows={2} value={note} onChange={(e) => setNote(e.target.value)} />
      <fieldset className="flex flex-col gap-3">
        <legend className="text-sm font-medium">후보 시간 <span className="font-normal text-muted">(서울 기준, 2~10개)</span></legend>
        {rows.map((r, i) => (
          <div key={i} className="flex flex-wrap items-end gap-2">
            <div className="min-w-36 flex-1"><TextInput label={`후보 ${i + 1} 날짜`} type="date" min={todayKey()} value={r.date} onChange={(e) => setRow(i, { date: e.target.value })} /></div>
            <div className="w-28"><TextInput label="시작" type="time" value={r.start} onChange={(e) => setRow(i, { start: e.target.value })} /></div>
            <div className="w-28"><TextInput label="종료" type="time" value={r.end} onChange={(e) => setRow(i, { end: e.target.value })} /></div>
            {rows.length > 2 && <Button variant="ghost" size="sm" onClick={() => setRows((x) => x.filter((_, j) => j !== i))} aria-label={`후보 ${i + 1} 삭제`}>삭제</Button>}
          </div>
        ))}
        {rows.length < 10 && (
          <div><Button variant="secondary" size="sm" onClick={() => setRows((x) => [...x, { ...x[x.length - 1], date: addDays(x[x.length - 1].date, 1) }])}>후보 추가</Button></div>
        )}
      </fieldset>
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      <div className="flex gap-2">
        <Button type="submit" loading={create.isPending}>투표 올리기</Button>
        <Button variant="ghost" onClick={onDone}>취소</Button>
      </div>
    </form>
  )
}
