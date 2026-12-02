import { useMemo } from 'react'
import { Link, useSearchParams } from 'react-router'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button, buttonClass } from '@/components/ui/Button'
import { usePartyContext } from '@/features/parties/PartyContext'
import { buildIcs, downloadIcs } from '@/lib/ics'
import { can } from '@/lib/permissions'
import { addDays, addMonths, dayKey, dayRange, findConflicts, monthGrid, monthStartKey, startOfWeekKey, todayKey } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import { usePartySchedules } from './api'
import { GroupedList, MonthGrid, weekKeys } from './ScheduleViews'

type View = 'month' | 'week' | 'day' | 'list'
const VIEWS: Array<[View, string]> = [['month', '월'], ['week', '주'], ['day', '일'], ['list', '목록']]

function rangeFor(view: View, anchor: string) {
  if (view === 'month') { const g = monthGrid(anchor); return [g[0], addDays(g[41], 1)] as const }
  if (view === 'week') { const s = startOfWeekKey(anchor); return [s, addDays(s, 7)] as const }
  if (view === 'day') return [anchor, addDays(anchor, 1)] as const
  const t = todayKey()
  return [t, addDays(t, 60)] as const
}

function titleFor(view: View, anchor: string) {
  if (view === 'month') return `${anchor.slice(0, 4)}년 ${Number(anchor.slice(5, 7))}월`
  if (view === 'week') { const w = weekKeys(anchor); return `${w[0].slice(5).replace('-', '/')} – ${w[6].slice(5).replace('-', '/')}` }
  if (view === 'day') return formatSeoul(`${anchor}T12:00:00+09:00`, 'yyyy년 M월 d일')
  return '앞으로 60일'
}

function step(view: View, anchor: string, dir: 1 | -1) {
  if (view === 'month') return addMonths(monthStartKey(anchor), dir)
  if (view === 'week') return addDays(anchor, 7 * dir)
  return addDays(anchor, dir)
}

export function SchedulePage() {
  const { party, myRole, permissions } = usePartyContext()
  const [params, setParams] = useSearchParams()
  const view = (VIEWS.find(([v]) => v === params.get('v'))?.[0] ?? 'month') as View
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get('d') ?? '') ? params.get('d')! : todayKey()
  const [fromKey, toKey] = rangeFor(view, anchor)
  const range = dayRange(fromKey, toKey)
  const schedules = usePartySchedules(party.id, range.from, range.to)
  const conflicts = useMemo(() => findConflicts(schedules.data ?? []), [schedules.data])
  const canEdit = can(myRole, permissions, 'SCHEDULE_EDIT') && !party.archived_at

  const go = (patch: { v?: View; d?: string }) => {
    const next = new URLSearchParams(params)
    if (patch.v) next.set('v', patch.v)
    if (patch.d) next.set('d', patch.d)
    setParams(next, { replace: true })
  }

  const items = schedules.data ?? []
  const dayItems = (k: string) => items.filter((i) => dayKey(i.start_at) === k)
  const shown = view === 'month' || view === 'day' ? dayItems(anchor) : items

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1" role="group" aria-label="보기 방식">
          {VIEWS.map(([v, label]) => (
            <button key={v} type="button" aria-pressed={view === v} onClick={() => go({ v })}
              className={cn('min-h-9 cursor-pointer rounded-md border px-3 text-sm', view === v ? 'border-gold text-gold' : 'border-elevated text-muted hover:text-ink')}>{label}</button>
          ))}
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" disabled={items.length === 0} onClick={() => downloadIcs(`${party.name}-일정`, buildIcs(
            items.map((s) => ({ id: s.id, title: s.title, start: s.start_at, end: s.end_at, description: s.goal, cancelled: s.is_cancelled })), party.name))}>
            .ics 내보내기
          </Button>
        {canEdit && <Link to={`/parties/${party.id}/schedules/new${view === 'day' || view === 'month' ? `?d=${anchor}` : ''}`} className={buttonClass('primary', 'sm')}>일정 등록</Link>}
        </div>
      </div>

      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{titleFor(view, anchor)}</h2>
        {view !== 'list' && (
          <div className="flex gap-1">
            <Button variant="secondary" size="sm" aria-label="이전" onClick={() => go({ d: step(view, anchor, -1) })}>이전</Button>
            <Button variant="secondary" size="sm" onClick={() => go({ d: todayKey() })}>오늘</Button>
            <Button variant="secondary" size="sm" aria-label="다음" onClick={() => go({ d: step(view, anchor, 1) })}>다음</Button>
          </div>
        )}
      </div>

      {schedules.isLoading ? <LoadingBlock /> : schedules.error ? <ErrorNotice error={schedules.error} onRetry={() => schedules.refetch()} /> : (
        <>
          {view === 'month' && <MonthGrid anchor={anchor} selected={anchor} items={items} onSelect={(k) => go({ d: k })} />}
          {view === 'week' && (
            <div className="flex flex-col gap-6">
              {weekKeys(anchor).map((k) => (
                <section key={k}>
                  <GroupedList items={dayItems(k)} conflicts={conflicts} />
                  {dayItems(k).length === 0 && <p className="text-sm text-muted">{Number(k.slice(5, 7))}/{Number(k.slice(8))} 일정 없음</p>}
                </section>
              ))}
            </div>
          )}
          {(view === 'month' || view === 'day') && (
            shown.length === 0
              ? <EmptyState title="이 날은 일정이 없어요" description={canEdit ? '일정 등록 버튼으로 새 일정을 만들 수 있어요.' : undefined} />
              : <GroupedList items={shown} conflicts={conflicts} />
          )}
          {view === 'list' && (
            shown.length === 0
              ? <EmptyState title="예정된 일정이 없어요" description="앞으로 60일 안에 등록된 일정이 없어요." />
              : <GroupedList items={shown} conflicts={conflicts} />
          )}
        </>
      )}
    </div>
  )
}
