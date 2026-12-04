import { useUnsavedGuard } from '@/lib/useUnsavedGuard'
import { useState, type FormEvent } from 'react'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SelectInput, TextArea, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { usePartyContext } from '@/features/parties/PartyContext'
import { toUserMessage } from '@/lib/errors'
import { PARTY_TYPES, PARTY_TYPE_LABEL, RAID_STATUS_LABEL, RAID_STATUS_TONE } from '@/lib/labels'
import { attemptsCsv, downloadCsv, raidCsv } from '@/lib/csv'
import { can } from '@/lib/permissions'
import { attemptSummary } from '@/lib/stats'
import { formatSeoul } from '@/lib/time'
import type { PartyType, RaidAttempt, RaidProgress, RaidStatus } from '@/types/db'
import {
  useDeleteAttempt, useDeleteRaid, useRaidAttempts, useRaidProgress, useRecordAttempt, useSaveRaid, useSaveRaidNotes, type RaidInput,
} from './api'

const STATUSES = Object.keys(RAID_STATUS_LABEL) as RaidStatus[]
const blank = (type: PartyType): RaidInput => ({
  id: null, contentType: type, raidName: '', floor: null, current: '', target: '', status: 'NOT_STARTED', video: '', material: '',
})
const fromRow = (r: RaidProgress): RaidInput => ({
  id: r.id, contentType: r.content_type, raidName: r.raid_name, floor: r.floor, current: r.current_progress ?? '',
  target: r.target_progress ?? '', status: r.status, video: r.video_url ?? '', material: r.material_url ?? '',
})

export function RaidPage() {
  const { party, myRole, permissions } = usePartyContext()
  const canEdit = can(myRole, permissions, 'RAID_EDIT') && !party.archived_at
  const progress = useRaidProgress(party.id)
  const attempts = useRaidAttempts(party.id)
  const [editing, setEditing] = useState<RaidInput | null>(null)

  if (progress.isLoading || attempts.isLoading) return <LoadingBlock />
  const error = progress.error ?? attempts.error
  if (error) return <ErrorNotice error={error} onRetry={() => { progress.refetch(); attempts.refetch() }} />

  const rows = progress.data ?? []
  const byRaid = new Map<string, RaidAttempt[]>()
  for (const a of attempts.data ?? []) byRaid.set(a.raid_progress_id, [...(byRaid.get(a.raid_progress_id) ?? []), a])

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted">공대가 도전 중인 레이드와 트라이 기록이에요.</p>
        <div className="flex gap-2">
          {rows.length > 0 && (
            <>
              <Button size="sm" variant="secondary" onClick={() => downloadCsv(`${party.name}-레이드`, raidCsv(rows, attempts.data ?? []))}>레이드 CSV</Button>
              <Button size="sm" variant="secondary" disabled={!attempts.data?.length} onClick={() => downloadCsv(`${party.name}-트라이기록`, attemptsCsv(attempts.data ?? [], (id) => rows.find((x) => x.id === id)?.raid_name ?? ''))}>트라이 CSV</Button>
            </>
          )}
          {canEdit && !editing && <Button size="sm" onClick={() => setEditing(blank(party.type))}>레이드 추가</Button>}
        </div>
      </div>

      {editing && <RaidForm partyId={party.id} value={editing} onClose={() => setEditing(null)} />}

      {rows.length === 0 && !editing ? (
        <EmptyState title="기록된 레이드가 없어요" description={canEdit ? '레이드 추가로 도전 중인 콘텐츠를 등록해 보세요.' : '공대장이 등록하면 여기에 보여요.'} />
      ) : (
        <ul className="divide-y divide-elevated border-y border-elevated">
          {rows.map((r) => (
            <RaidRow key={r.id} row={r} attempts={byRaid.get(r.id) ?? []} canEdit={canEdit} onEdit={() => setEditing(fromRow(r))} partyId={party.id} />
          ))}
        </ul>
      )}
    </div>
  )
}

function RaidRow({ row, attempts, canEdit, onEdit, partyId }: { row: RaidProgress; attempts: RaidAttempt[]; canEdit: boolean; onEdit: () => void; partyId: string }) {
  const [open, setOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const del = useDeleteRaid(partyId)
  const toast = useToast()
  const sum = attemptSummary([...attempts].reverse())

  const remove = async () => {
    try { await del.mutateAsync(row.id); toast.success('삭제했어요.'); setConfirmDelete(false) }
    catch (e) { toast.error(toUserMessage(e)) }
  }

  return (
    <li className="flex flex-col gap-3 py-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="font-bold">{row.raid_name}{row.floor ? ` ${row.floor}층` : ''}</h3>
            <Badge tone={RAID_STATUS_TONE[row.status]}>{RAID_STATUS_LABEL[row.status]}</Badge>
            <span className="text-xs text-muted">{PARTY_TYPE_LABEL[row.content_type]}</span>
          </div>
          <p className="mt-1 text-sm text-muted">
            현재 {row.current_progress ?? '-'}{row.target_progress ? ` · 목표 ${row.target_progress}` : ''}
            {row.cleared_at && ` · ${formatSeoul(row.cleared_at, 'yyyy.M.d')} 클리어`}
          </p>
          <p className="mt-0.5 text-xs text-muted">트라이 {sum.total}회{sum.clearedAt ? ` · ${sum.clearedAt}번째에 클리어` : ''}</p>
          {row.notes && !open && <p className="mt-2 max-w-2xl whitespace-pre-wrap break-words border-l-2 border-gold/50 pl-3 text-sm leading-relaxed">{row.notes}</p>}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {row.video_url && <a className="min-h-9 content-center text-sm text-gold underline" href={row.video_url} target="_blank" rel="noreferrer noopener">영상</a>}
          {row.material_url && <a className="min-h-9 content-center text-sm text-gold underline" href={row.material_url} target="_blank" rel="noreferrer noopener">공략</a>}
          <Button size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen(!open)}>트라이 기록</Button>
          {canEdit && <Button size="sm" variant="secondary" onClick={onEdit}>수정</Button>}
        </div>
      </div>
      {open && <Notes partyId={partyId} row={row} canEdit={canEdit} />}
      {open && <Attempts partyId={partyId} raidId={row.id} attempts={attempts} canEdit={canEdit} onDeleteRaid={() => setConfirmDelete(true)} />}
      <ConfirmDialog open={confirmDelete} title="레이드 기록을 삭제할까요?" danger confirmLabel="삭제" loading={del.isPending}
        onConfirm={remove} onCancel={() => setConfirmDelete(false)}>
        트라이 기록도 함께 삭제되고 되돌릴 수 없어요.
      </ConfirmDialog>
    </li>
  )
}

function Notes({ partyId, row, canEdit }: { partyId: string; row: RaidProgress; canEdit: boolean }) {
  const save = useSaveRaidNotes(partyId)
  const toast = useToast()
  const [text, setText] = useState(row.notes ?? '')
  const dirty = text.trim() !== (row.notes ?? '')
  useUnsavedGuard(canEdit && dirty)
  if (!canEdit) return row.notes ? <p className="whitespace-pre-wrap break-words border-l-2 border-elevated pl-4 text-sm leading-relaxed">{row.notes}</p> : null
  const onSave = async () => {
    try { await save.mutateAsync({ id: row.id, notes: text }); toast.success('메모를 저장했어요.') }
    catch (e) { toast.error(toUserMessage(e)) }
  }
  return (
    <div className="flex flex-col gap-2 border-l-2 border-elevated pl-4">
      <TextArea label="층 공략 메모" value={text} maxLength={2000} placeholder="예: 2페이즈 시작 전에 버프 갱신, 탱커 교대는 3번째 장판 뒤"
        hint={`${text.length}/2000 · 공대원 모두에게 보여요.`} onChange={(e) => setText(e.target.value)} />
      <div><Button size="sm" disabled={!dirty} loading={save.isPending} onClick={onSave}>메모 저장</Button></div>
    </div>
  )
}

function Attempts({ partyId, raidId, attempts, canEdit, onDeleteRaid }: { partyId: string; raidId: string; attempts: RaidAttempt[]; canEdit: boolean; onDeleteRaid: () => void }) {
  const record = useRecordAttempt(partyId)
  const delAttempt = useDeleteAttempt(partyId)
  const toast = useToast()
  const [note, setNote] = useState('')

  const add = async (result: 'WIPE' | 'CLEAR') => {
    try { await record.mutateAsync({ progress: raidId, result, note }); setNote(''); toast.success('기록했어요.') }
    catch (e) { toast.error(toUserMessage(e)) }
  }

  return (
    <div className="flex flex-col gap-3 border-l-2 border-elevated pl-4">
      {canEdit && (
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="flex-1"><TextInput label="메모 (선택)" value={note} maxLength={200} placeholder="예: 2페이즈 광뎀에서 전멸" onChange={(e) => setNote(e.target.value)} /></div>
          <div className="flex gap-2 sm:shrink-0">
            <Button variant="secondary" className="flex-1 whitespace-nowrap sm:flex-none" loading={record.isPending} onClick={() => add('WIPE')}>전멸</Button>
            <Button className="flex-1 whitespace-nowrap sm:flex-none" loading={record.isPending} onClick={() => add('CLEAR')}>클리어</Button>
          </div>
        </div>
      )}
      {attempts.length === 0 ? <p className="text-sm text-muted">아직 기록이 없어요.</p> : (
        <ul className="flex flex-col">
          {attempts.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-elevated/60 py-2 text-sm last:border-0">
              <span className="w-8 shrink-0 text-muted">#{a.attempt_no}</span>
              <Badge tone={a.result === 'CLEAR' ? 'ok' : 'muted'}>{a.result === 'CLEAR' ? '클리어' : '전멸'}</Badge>
              <span className="flex-1 text-xs text-muted">{formatSeoul(a.attempted_at, 'M/d HH:mm')}</span>
              {canEdit && <button type="button" className="min-h-9 shrink-0 cursor-pointer whitespace-nowrap px-1 text-xs text-muted hover:text-danger"
                onClick={() => delAttempt.mutate(a.id, { onError: (e) => toast.error(toUserMessage(e)) })}>삭제</button>}
              {a.progress_note && <span className="basis-full break-words pl-11">{a.progress_note}</span>}
            </li>
          ))}
        </ul>
      )}
      {canEdit && <button type="button" onClick={onDeleteRaid} className="min-h-9 cursor-pointer self-start text-xs text-muted hover:text-danger">이 레이드 기록 전체 삭제</button>}
    </div>
  )
}

function RaidForm({ partyId, value, onClose }: { partyId: string; value: RaidInput; onClose: () => void }) {
  const save = useSaveRaid(partyId)
  const toast = useToast()
  const [v, setV] = useState(value)
  const [err, setErr] = useState<string | null>(null)
  const set = <K extends keyof RaidInput>(k: K, x: RaidInput[K]) => setV((p) => ({ ...p, [k]: x }))

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!v.raidName.trim()) return setErr('레이드 이름을 입력해 주세요.')
    if ([v.video, v.material].some((u) => u.trim() && !/^https?:\/\//i.test(u.trim()))) return setErr('링크는 http:// 또는 https://로 시작해야 해요.')
    setErr(null)
    try { await save.mutateAsync(v); toast.success('저장했어요.'); onClose() }
    catch (e2) { toast.error(toUserMessage(e2)) }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 rounded-lg border border-elevated bg-surface p-4" noValidate>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextInput label="레이드 이름" value={v.raidName} maxLength={60} placeholder="예: 에덴 공명편" onChange={(e) => set('raidName', e.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <SelectInput label="종류" value={v.contentType} onChange={(e) => set('contentType', e.target.value as PartyType)}>
            {PARTY_TYPES.map((t) => <option key={t} value={t}>{PARTY_TYPE_LABEL[t]}</option>)}
          </SelectInput>
          <TextInput label="층 (선택)" type="number" inputMode="numeric" min={1} max={20} value={v.floor ?? ''}
            onChange={(e) => set('floor', e.target.value ? Number(e.target.value) : null)} />
        </div>
        <TextInput label="현재 진행도" value={v.current} maxLength={60} placeholder="예: 3페이즈 초반" onChange={(e) => set('current', e.target.value)} />
        <TextInput label="목표 (선택)" value={v.target} maxLength={60} onChange={(e) => set('target', e.target.value)} />
        <SelectInput label="상태" value={v.status} onChange={(e) => set('status', e.target.value as RaidStatus)}>
          {STATUSES.map((s) => <option key={s} value={s}>{RAID_STATUS_LABEL[s]}</option>)}
        </SelectInput>
        <span />
        <TextInput label="영상 링크 (선택)" type="url" value={v.video} maxLength={500} onChange={(e) => set('video', e.target.value)} />
        <TextInput label="공략 링크 (선택)" type="url" value={v.material} maxLength={500} onChange={(e) => set('material', e.target.value)} />
      </div>
      {err && <p role="alert" className="text-sm text-danger">{err}</p>}
      <div className="flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>취소</Button>
        <Button type="submit" loading={save.isPending}>저장</Button>
      </div>
    </form>
  )
}
