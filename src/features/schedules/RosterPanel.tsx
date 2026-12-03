import { useMemo, useState, type DragEvent } from 'react'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { JobIcon } from '@/components/common/JobIcon'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { inputClass, SelectInput, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { SharePanel } from '@/features/share/SharePanel'
import { useJobs } from '@/features/parties/api'
import { toUserMessage } from '@/lib/errors'
import { ATTENDANCE_LABEL, ATTENDANCE_TONE } from '@/lib/labels'
import { clearPosition, placeMember, rosterCompleteness, rosterToText, sameDraft, toDraft, toPayload } from '@/lib/roster'
import { useUnsavedGuard } from '@/lib/useUnsavedGuard'
import { addDays, dayKey, dayRange, suggestSubstitutes, WEEKDAY_SHORT, weekdayOf } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { Job, PartyMember, PositionKind, RosterDraftItem, RosterPosition, Schedule } from '@/types/db'
import {
  useApplyTemplate, useAttendance, useCopyRoster, useDeleteTemplate, usePartySchedules, useRoster, useRosterPositions,
  useSaveRoster, useSaveTemplate, useTemplates,
} from './api'

const memberName = (m: PartyMember | undefined) => m?.profiles?.nickname ?? '알 수 없음'
const KIND_LABEL: Record<PositionKind, string> = { TANK: '탱커', HEALER: '힐러', DPS: '딜러' }

export function RosterPanel({ schedule, members, canEdit }: { schedule: Schedule; members: PartyMember[]; canEdit: boolean }) {
  const positions = useRosterPositions()
  const roster = useRoster(schedule.id)
  const jobs = useJobs()
  if (positions.isLoading || roster.isLoading || jobs.isLoading) return <LoadingBlock />
  const error = positions.error ?? roster.error ?? jobs.error
  if (error) return <ErrorNotice error={error} onRetry={() => { positions.refetch(); roster.refetch(); jobs.refetch() }} />
  // 서버 값이 바뀌면(복사·템플릿 적용 등) 편집기를 새로 만들어 화면과 서버를 맞춥니다.
  const key = JSON.stringify(roster.data)
  return <RosterEditor key={key} schedule={schedule} members={members} canEdit={canEdit} positions={positions.data!} jobs={jobs.data!} server={roster.data!} />
}

type EditorProps = {
  schedule: Schedule; members: PartyMember[]; canEdit: boolean
  positions: RosterPosition[]; jobs: Job[]; server: import('@/types/db').RosterAssignment[]
}

function RosterEditor({ schedule, members, canEdit, positions, jobs, server }: EditorProps) {
  const toast = useToast()
  const initial = useMemo(() => toDraft(positions, server), [positions, server])
  const [draft, setDraft] = useState<RosterDraftItem[]>(initial)
  const [suggestFor, setSuggestFor] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState<string | null>(null)
  const save = useSaveRoster(schedule.id)
  const attendance = useAttendance(schedule.id)

  const kindOf = (pos: string) => positions.find((p) => p.code === pos)!.kind
  const ctx = { kindOf, members, jobs }
  const dirty = !sameDraft(draft, initial)
  useUnsavedGuard(dirty)
  const assignedIds = draft.flatMap((d) => (d.member_user_id ? [d.member_user_id] : []))
  const memberById = new Map(members.map((m) => [m.user_id, m]))
  const statusOf = new Map((attendance.data ?? []).map((a) => [a.user_id, a.status]))
  const { filled, total } = rosterCompleteness(draft)
  const jobName = (code: string | null) => jobs.find((j) => j.code === code)?.name_ko

  const patch = (pos: string, change: Partial<RosterDraftItem>) =>
    setDraft((d) => d.map((x) => (x.position_code === pos ? { ...x, ...change } : x)))
  const place = (userId: string, pos: string, substitute = false) => setDraft((d) => placeMember(d, userId, pos, { ...ctx, substitute }))

  const onDrop = (e: DragEvent, pos: string) => {
    e.preventDefault(); setDragOver(null)
    const id = e.dataTransfer.getData('text/plain')
    if (id && memberById.has(id)) place(id, pos)
  }
  const dragProps = (userId: string) => canEdit ? {
    draggable: true, onDragStart: (e: DragEvent) => { e.dataTransfer.setData('text/plain', userId); e.dataTransfer.effectAllowed = 'move' },
  } : {}

  const onSave = async () => {
    try { await save.mutateAsync(toPayload(draft)); toast.success('로스터를 저장했어요.') }
    catch (e) { toast.error(toUserMessage(e)) }
  }

  const onCopyText = async () => {
    const day = dayKey(schedule.start_at)
    const text = rosterToText(
      { title: schedule.title, startLabel: `${formatSeoul(schedule.start_at, 'M/d')}(${WEEKDAY_SHORT[weekdayOf(day)]}) ${formatSeoul(schedule.start_at, 'HH:mm')}` },
      initial, (id) => memberName(memberById.get(id)), (c) => jobName(c),
    )
    try { await navigator.clipboard.writeText(text); toast.success('로스터를 복사했어요. 디스코드에 붙여 넣어 보세요.') }
    catch { toast.error('복사하지 못했어요. 브라우저의 클립보드 권한을 확인해 주세요.') }
  }

  const pool = members.filter((m) => !assignedIds.includes(m.user_id))

  return (
    <section aria-labelledby="roster-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="roster-title" className="text-lg font-bold">로스터 <span className="ml-1 text-sm font-normal text-muted">{filled}/{total}</span></h2>
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" disabled={filled === 0 || dirty} title={dirty ? '저장한 뒤에 복사할 수 있어요' : undefined} onClick={onCopyText}>텍스트 복사</Button>
          {canEdit && (
            <>
              <Button size="sm" variant="secondary" disabled={!dirty} onClick={() => setDraft(initial)}>되돌리기</Button>
              <Button size="sm" disabled={!dirty} loading={save.isPending} onClick={onSave}>저장</Button>
            </>
          )}
        </div>
      </div>

      <ul className="flex flex-col">
        {positions.map((p) => {
          const item = draft.find((d) => d.position_code === p.code)!
          const m = item.member_user_id ? memberById.get(item.member_user_id) : undefined
          const status = item.member_user_id ? (statusOf.get(item.member_user_id) ?? 'PENDING') : null
          const external = item.substitute_name !== null
          return (
            <li key={p.code} onDragOver={canEdit ? (e) => { e.preventDefault(); setDragOver(p.code) } : undefined}
              onDragLeave={() => setDragOver((c) => (c === p.code ? null : c))} onDrop={canEdit ? (e) => onDrop(e, p.code) : undefined}
              className={cn('border-t border-elevated py-3 first:border-t-0', dragOver === p.code && 'bg-elevated')}>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <div className="flex w-full shrink-0 items-baseline gap-2 sm:block sm:w-24">
                  <p className="font-display text-base text-gold">{p.code}</p>
                  <p className="text-xs text-muted">{KIND_LABEL[p.kind]}</p>
                </div>

                {canEdit ? (
                  <div className="flex w-full min-w-0 flex-wrap items-end gap-3 sm:w-auto sm:flex-1">
                    <div className="w-full sm:w-56">
                      {external ? (
                        <TextInput label="외부 대타 이름" value={item.substitute_name ?? ''} maxLength={30} onChange={(e) => patch(p.code, { substitute_name: e.target.value, member_user_id: null, is_substitute: true })} />
                      ) : (
                        <SelectInput label="공대원" value={item.member_user_id ?? ''} onChange={(e) => e.target.value ? place(e.target.value, p.code) : setDraft((d) => clearPosition(d, p.code))}>
                          <option value="">비어 있음</option>
                          {members.map((x) => <option key={x.user_id} value={x.user_id} disabled={assignedIds.includes(x.user_id) && x.user_id !== item.member_user_id}>{memberName(x)}</option>)}
                        </SelectInput>
                      )}
                    </div>
                    <div className="w-full sm:w-40">
                      <SelectInput label="직업" value={item.job_code ?? ''} adornment={item.job_code ? <JobIcon job={jobs.find((j) => j.code === item.job_code)} code={item.job_code} size={18} /> : undefined} onChange={(e) => patch(p.code, { job_code: e.target.value || null })}>
                        <option value="">선택 안 함</option>
                        {jobs.map((j) => <option key={j.code} value={j.code}>{j.name_ko}</option>)}
                      </SelectInput>
                    </div>
                    <div className="flex flex-wrap gap-2 pb-0.5">
                      <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                        <input type="checkbox" className="size-4 accent-gold" checked={item.is_substitute} disabled={external}
                          onChange={(e) => patch(p.code, { is_substitute: e.target.checked })} />대타
                      </label>
                      <Button size="sm" variant="ghost" className="min-h-11" onClick={() => patch(p.code, external ? { substitute_name: null, is_substitute: false } : { substitute_name: '', member_user_id: null, is_substitute: true })}>
                        {external ? '공대원으로 선택' : '외부 대타'}
                      </Button>
                      <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setSuggestFor(suggestFor === p.code ? null : p.code)} aria-expanded={suggestFor === p.code}>대타 후보</Button>
                      {(item.member_user_id || item.substitute_name || item.job_code) && <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setDraft((d) => clearPosition(d, p.code))}>비우기</Button>}
                    </div>
                  </div>
                ) : (
                  <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2 text-sm">
                    <span className={cn('font-medium', !m && !item.substitute_name && 'text-muted')}>{item.substitute_name ?? (m ? memberName(m) : '비어 있음')}</span>
                    {jobName(item.job_code) && <span className="flex items-center gap-1.5 text-muted"><JobIcon job={jobs.find((j) => j.code === item.job_code)} />{jobName(item.job_code)}</span>}
                    {item.is_substitute && <Badge tone="warn">대타</Badge>}
                  </div>
                )}
                {status && <Badge tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</Badge>}
              </div>

              {canEdit && suggestFor === p.code && (
                <Suggestions kind={p.kind} members={members} attendance={attendance.data ?? []} assigned={assignedIds} jobs={jobs}
                  onPick={(id) => { place(id, p.code, true); setSuggestFor(null) }} />
              )}
            </li>
          )
        })}
      </ul>

      {canEdit && (
        <div>
          <h3 className="mb-2 text-sm font-bold text-muted">배치되지 않은 공대원 {pool.length > 0 && <span className="font-normal">· 끌어서 자리에 놓을 수 있어요</span>}</h3>
          {pool.length === 0 ? <p className="text-sm text-muted">모두 배치됐어요.</p> : (
            <ul className="flex flex-wrap gap-2">
              {pool.map((m) => {
                const s = statusOf.get(m.user_id) ?? 'PENDING'
                return (
                  <li key={m.user_id} {...dragProps(m.user_id)} className="flex cursor-grab items-center gap-2 border border-elevated bg-surface px-3 py-2 text-sm active:cursor-grabbing">
                    {memberName(m)} <Badge tone={ATTENDANCE_TONE[s]}>{ATTENDANCE_LABEL[s]}</Badge>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      {canEdit && <RosterTools schedule={schedule} draft={draft} dirty={dirty} />}
      {canEdit && <SharePanel scheduleId={schedule.id} />}
    </section>
  )
}

function Suggestions({ kind, members, attendance, assigned, jobs, onPick }: {
  kind: PositionKind; members: PartyMember[]; attendance: Array<{ user_id: string; status: import('@/types/db').AttendanceStatus }>
  assigned: string[]; jobs: Job[]; onPick: (userId: string) => void
}) {
  const list = suggestSubstitutes(kind, members, attendance, assigned, jobs)
  return (
    <div className="mt-3 border border-elevated bg-surface p-3">
      <p className="mb-2 text-xs text-muted">참석 응답한 사람, 주직업이 맞는 사람 순서예요. 불참자와 이미 배치된 사람은 빠져 있어요.</p>
      {list.length === 0 ? <p className="text-sm text-muted">이 자리에 넣을 수 있는 후보가 없어요. 외부 대타를 입력할 수도 있어요.</p> : (
        <ul className="flex flex-wrap gap-2">
          {list.map((c) => (
            <li key={c.member.user_id}>
              <button type="button" onClick={() => onPick(c.member.user_id)} className="flex min-h-11 cursor-pointer items-center gap-2 border border-elevated px-3 text-sm hover:bg-elevated">
                {memberName(c.member)}
                <span className="text-xs text-muted">{jobs.find((j) => j.code === c.jobCode)?.name_ko}{c.matchedBy === 'sub' ? '(부)' : ''}</span>
                <Badge tone={ATTENDANCE_TONE[c.status]}>{ATTENDANCE_LABEL[c.status]}</Badge>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** 지난 일정 로스터 복사, 편성 템플릿 저장·적용 */
function RosterTools({ schedule, dirty }: { schedule: Schedule; draft: RosterDraftItem[]; dirty: boolean }) {
  const toast = useToast()
  const day = dayKey(schedule.start_at)
  const range = dayRange(addDays(day, -60), day)
  const earlier = usePartySchedules(schedule.party_id, range.from, schedule.start_at)
  const templates = useTemplates(schedule.party_id)
  const copy = useCopyRoster(schedule.id)
  const saveTpl = useSaveTemplate(schedule.party_id)
  const applyTpl = useApplyTemplate(schedule.id)
  const delTpl = useDeleteTemplate(schedule.party_id)
  const [from, setFrom] = useState('')
  const [tpl, setTpl] = useState('')
  const [name, setName] = useState('')

  const run = async (fn: () => Promise<unknown>, ok: string) => {
    try { await fn(); toast.success(ok) } catch (e) { toast.error(toUserMessage(e)) }
  }
  const recent = [...(earlier.data ?? [])].filter((s) => s.id !== schedule.id).reverse().slice(0, 10)

  return (
    <div className="grid gap-6 border-t border-elevated pt-5 md:grid-cols-2">
      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-bold">지난 일정에서 복사</h3>
        <SelectInput label="복사할 일정" value={from} onChange={(e) => setFrom(e.target.value)} hint={dirty ? '저장하지 않은 변경은 사라져요.' : undefined}>
          <option value="">선택해 주세요</option>
          {recent.map((s) => <option key={s.id} value={s.id}>{formatSeoul(s.start_at, 'M/d HH:mm')} {s.title}</option>)}
        </SelectInput>
        <div><Button size="sm" variant="secondary" disabled={!from} loading={copy.isPending} onClick={() => run(() => copy.mutateAsync(from), '로스터를 복사했어요.')}>복사해서 덮어쓰기</Button></div>
      </div>

      <div className="flex flex-col gap-3">
        <h3 className="text-sm font-bold">편성 템플릿</h3>
        <SelectInput label="저장된 템플릿" value={tpl} onChange={(e) => setTpl(e.target.value)}>
          <option value="">선택해 주세요</option>
          {(templates.data ?? []).map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </SelectInput>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={!tpl} loading={applyTpl.isPending} onClick={() => run(() => applyTpl.mutateAsync(tpl), '템플릿을 적용했어요.')}>적용</Button>
          <Button size="sm" variant="danger" disabled={!tpl} loading={delTpl.isPending} onClick={() => run(async () => { await delTpl.mutateAsync(tpl); setTpl('') }, '템플릿을 삭제했어요.')}>삭제</Button>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="tpl-name" className="text-sm font-medium text-ink">현재 저장된 로스터를 템플릿으로</label>
          <div className="flex gap-2">
            <input id="tpl-name" className={inputClass} value={name} maxLength={30} placeholder="템플릿 이름" onChange={(e) => setName(e.target.value)} />
            <Button className="shrink-0" disabled={!name.trim()} loading={saveTpl.isPending} onClick={() => run(async () => { await saveTpl.mutateAsync({ name: name.trim(), scheduleId: schedule.id }); setName('') }, '템플릿을 저장했어요.')}>저장</Button>
          </div>
          {dirty && <p className="text-xs text-muted">저장된 로스터 기준이에요. 먼저 저장해 주세요.</p>}
        </div>
      </div>
    </div>
  )
}
