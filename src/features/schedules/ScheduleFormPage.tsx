import { useState, type FormEvent } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button, buttonClass } from '@/components/ui/Button'
import { SelectInput, TextArea, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { usePartyContext } from '@/features/parties/PartyContext'
import { toUserMessage } from '@/lib/errors'
import { PARTY_TYPES, PARTY_TYPE_LABEL } from '@/lib/labels'
import { can } from '@/lib/permissions'
import { addDays, dayRange, isoWeekday, todayKey } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { RecurrenceRule } from '@/types/db'
import { useCreateSchedule, usePartySchedules, useSchedule, useUpdateSchedule } from './api'
import { emptyValues, toInput, toRepeat, validate, valuesFromSchedule, type ScheduleFormValues } from './form'

const WEEKDAYS: Array<[number, string]> = [[1, '월'], [2, '화'], [3, '수'], [4, '목'], [5, '금'], [6, '토'], [7, '일']]

export function ScheduleFormPage({ mode }: { mode: 'create' | 'edit' }) {
  const { party, myRole, permissions } = usePartyContext()
  const { scheduleId = '' } = useParams()
  const [search] = useSearchParams()
  const existing = useSchedule(mode === 'edit' ? scheduleId : '')

  if (!can(myRole, permissions, 'SCHEDULE_EDIT') || party.archived_at) {
    return <EmptyState title="일정을 등록하거나 수정할 권한이 없어요" description="공대장 또는 일정 권한이 있는 부공대장만 할 수 있어요."
      action={<Link to={`/parties/${party.id}/schedules`} className={buttonClass('secondary')}>일정으로 돌아가기</Link>} />
  }
  if (mode === 'edit') {
    if (existing.isLoading) return <LoadingBlock />
    if (existing.error) return <ErrorNotice error={existing.error} onRetry={() => existing.refetch()} />
    if (!existing.data || existing.data.party_id !== party.id) return <EmptyState title="일정을 찾을 수 없어요" />
  }
  const qd = search.get('d')
  const initial = mode === 'edit' && existing.data
    ? valuesFromSchedule(existing.data)
    : emptyValues(party.type, qd && /^\d{4}-\d{2}-\d{2}$/.test(qd) ? qd : todayKey())
  return <ScheduleForm mode={mode} initial={initial} recurring={!!existing.data?.recurrence_id} scheduleId={scheduleId} />
}

function ScheduleForm({ mode, initial, recurring, scheduleId }: { mode: 'create' | 'edit'; initial: ScheduleFormValues; recurring: boolean; scheduleId: string }) {
  const { party } = usePartyContext()
  const navigate = useNavigate()
  const toast = useToast()
  const [v, setV] = useState(initial)
  const [scope, setScope] = useState<'THIS' | 'FOLLOWING'>('THIS')
  const [errors, setErrors] = useState<ReturnType<typeof validate>>({})
  const create = useCreateSchedule(party.id)
  const update = useUpdateSchedule(party.id, scheduleId)
  const busy = create.isPending || update.isPending
  const [pastId, setPastId] = useState('')
  const pastRange = dayRange(addDays(todayKey(), -120), addDays(todayKey(), 1))
  const past = usePartySchedules(mode === 'create' ? party.id : '', pastRange.from, pastRange.to)
  const pastList = [...(past.data ?? [])].filter((s) => !s.is_cancelled).reverse().slice(0, 30)
  // 날짜와 반복 설정은 지금 입력한 값을 두고, 제목·시각·목표·설명·참고 링크만 가져옵니다. (마감은 날짜가 달라지므로 비웁니다)
  const loadPast = (id: string) => {
    setPastId(id)
    const s = pastList.find((x) => x.id === id)
    if (!s) return
    const p = valuesFromSchedule(s)
    setV((cur) => ({ ...cur, title: p.title, content_type: p.content_type, startTime: p.startTime, endTime: p.endTime, goal: p.goal, description: p.description, reference_url: p.reference_url, deadline: '' }))
  }
  const set = <K extends keyof ScheduleFormValues>(k: K, value: ScheduleFormValues[K]) => setV((p) => ({ ...p, [k]: value }))
  const back = `/parties/${party.id}/schedules`

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const found = validate(v, { editing: mode === 'edit' })
    setErrors(found)
    if (Object.keys(found).length) return
    try {
      if (mode === 'create') {
        const id = await create.mutateAsync({ input: toInput(v), repeat: toRepeat(v) })
        toast.success(v.repeatRule ? '반복 일정을 등록했어요.' : '일정을 등록했어요.')
        navigate(`${back}/${id}`)
      } else {
        await update.mutateAsync({ input: toInput(v), scope })
        toast.success(scope === 'FOLLOWING' ? '이후 일정을 모두 수정했어요.' : '일정을 수정했어요.')
        navigate(`${back}/${scheduleId}`)
      }
    } catch (err) {
      toast.error(toUserMessage(err))
    }
  }

  const toggleDay = (d: number) => set('weekdays', v.weekdays.includes(d) ? v.weekdays.filter((x) => x !== d) : [...v.weekdays, d])
  const repeating = mode === 'create' && v.repeatRule !== ''

  return (
    <form onSubmit={submit} noValidate className="flex max-w-2xl flex-col gap-6">
      <h2 className="text-lg font-bold">{mode === 'create' ? '일정 등록' : '일정 수정'}</h2>

      {mode === 'edit' && recurring && (
        <fieldset className="flex flex-col gap-1 border border-elevated p-4">
          <legend className="px-1 text-sm font-medium">반복 일정이에요. 어디까지 바꿀까요?</legend>
          <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm"><input type="radio" className="accent-gold" checked={scope === 'THIS'} onChange={() => setScope('THIS')} />이번 회차만</label>
          <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-sm"><input type="radio" className="accent-gold" checked={scope === 'FOLLOWING'} onChange={() => setScope('FOLLOWING')} />이번 회차와 이후 모든 회차 (제목·내용·시각만 바뀌고, 날짜는 그대로예요)</label>
        </fieldset>
      )}

      {mode === 'create' && pastList.length > 0 && (
        <SelectInput label="지난 일정에서 불러오기" value={pastId} hint="제목·시각·목표·설명을 채워요. 날짜는 바꾸지 않아요." onChange={(e) => loadPast(e.target.value)}>
          <option value="">선택 안 함</option>
          {pastList.map((s) => <option key={s.id} value={s.id}>{formatSeoul(s.start_at, 'M/d')} · {s.title}</option>)}
        </SelectInput>
      )}
      <TextInput label="제목" value={v.title} maxLength={60} placeholder="예: 영식 4층 트라이" error={errors.title} onChange={(e) => set('title', e.target.value)} />
      <SelectInput label="콘텐츠 유형" value={v.content_type} onChange={(e) => set('content_type', e.target.value as ScheduleFormValues['content_type'])}>
        {PARTY_TYPES.map((t) => <option key={t} value={t}>{PARTY_TYPE_LABEL[t]}</option>)}
      </SelectInput>

      <div className="grid gap-4 sm:grid-cols-3">
        <TextInput label="날짜 (한국 시간)" type="date" value={v.date} error={errors.date} onChange={(e) => { set('date', e.target.value); if (mode === 'create' && e.target.value && v.repeatRule === '') set('weekdays', [isoWeekday(e.target.value)]) }} />
        <TextInput label="시작" type="time" value={v.startTime} error={errors.startTime} onChange={(e) => set('startTime', e.target.value)} />
        <TextInput label="종료" type="time" value={v.endTime} error={errors.endTime} hint="시작보다 이르면 다음 날 종료" onChange={(e) => set('endTime', e.target.value)} />
      </div>

      {mode === 'create' && (
        <fieldset className="flex flex-col gap-4 border border-elevated p-4">
          <legend className="px-1 text-sm font-medium">반복</legend>
          <SelectInput label="반복 방식" value={v.repeatRule} onChange={(e) => set('repeatRule', e.target.value as '' | RecurrenceRule)}>
            <option value="">반복 안 함</option>
            <option value="WEEKLY">매주</option>
            <option value="BIWEEKLY">격주</option>
          </SelectInput>
          {repeating && (
            <>
              <div>
                <p className="mb-1.5 text-sm font-medium">요일</p>
                <div className="flex flex-wrap gap-1.5" role="group" aria-label="반복 요일">
                  {WEEKDAYS.map(([d, label]) => (
                    <button key={d} type="button" aria-pressed={v.weekdays.includes(d)} onClick={() => toggleDay(d)}
                      className={cn('size-11 cursor-pointer rounded-md border text-sm', v.weekdays.includes(d) ? 'border-gold text-gold' : 'border-elevated text-muted hover:text-ink')}>{label}</button>
                  ))}
                </div>
                {errors.weekdays && <p role="alert" className="mt-1.5 text-xs text-danger">{errors.weekdays}</p>}
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <TextInput label="반복 종료일 (선택)" type="date" value={v.repeatUntil} error={errors.repeatUntil} hint="비우면 12주 치를 먼저 만들고, 이후 더 만들 수 있어요." onChange={(e) => set('repeatUntil', e.target.value)} />
                <TextInput label="참석 마감 (선택)" type="number" min={1} max={720} inputMode="numeric" value={v.deadlineHoursBefore} error={errors.deadlineHoursBefore} hint="시작 몇 시간 전에 마감할까요?" onChange={(e) => set('deadlineHoursBefore', e.target.value)} />
              </div>
            </>
          )}
        </fieldset>
      )}

      <TextInput label="목표 (선택)" value={v.goal} maxLength={200} placeholder="예: 4층 페이즈 2 안정화" error={errors.goal} onChange={(e) => set('goal', e.target.value)} />
      <TextArea label="설명 (선택)" value={v.description} maxLength={2000} error={errors.description} onChange={(e) => set('description', e.target.value)} />
      <TextInput label="참고 링크 (선택)" type="url" value={v.reference_url} placeholder="https://" error={errors.reference_url} onChange={(e) => set('reference_url', e.target.value)} />
      {!repeating && (
        <TextInput label="참석 마감 (선택)" type="datetime-local" value={v.deadline} error={errors.deadline} hint="마감 이후에는 공대원이 직접 응답을 바꿀 수 없어요." onChange={(e) => set('deadline', e.target.value)} />
      )}

      <div className="flex gap-2">
        <Button type="submit" loading={busy}>{mode === 'create' ? '등록' : '저장'}</Button>
        <Link to={mode === 'edit' ? `${back}/${scheduleId}` : back} className={buttonClass('secondary')}>취소</Link>
      </div>
    </form>
  )
}
