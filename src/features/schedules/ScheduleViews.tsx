import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { Badge } from '@/components/ui/Badge'
import { ATTENDANCE_LABEL, ATTENDANCE_TONE, PARTY_TYPE_LABEL } from '@/lib/labels'
import { addDays, dayKey, monthGrid, todayKey, WEEKDAY_SHORT, weekdayOf } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { AttendanceStatus, Schedule } from '@/types/db'

export type ListItem = Schedule & { parties?: { name: string } | null }

export const schedulePath = (s: Pick<Schedule, 'party_id' | 'id'>) => `/parties/${s.party_id}/schedules/${s.id}`

type RowProps = {
  item: ListItem
  conflict?: boolean
  myStatus?: AttendanceStatus
  showParty?: boolean
  showDate?: boolean
  footer?: ReactNode
}

/** 일정 한 줄: 시간 · 제목 · 상태 */
export function ScheduleRow({ item, conflict, myStatus, showParty, showDate, footer }: RowProps) {
  const time = `${formatSeoul(item.start_at, 'HH:mm')}–${formatSeoul(item.end_at, 'HH:mm')}`
  return (
    <li className="border-t border-elevated first:border-t-0">
      <Link to={schedulePath(item)} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-1 py-3 text-ink hover:bg-surface">
        <span className="w-28 shrink-0 text-sm tabular-nums text-muted">
          {showDate ? `${formatSeoul(item.start_at, 'M/d')}(${WEEKDAY_SHORT[weekdayOf(dayKey(item.start_at))]}) ` : ''}{time}
        </span>
        <span className={cn('min-w-0 flex-1 font-medium', item.is_cancelled && 'text-muted line-through')}>
          {item.title}
          {showParty && item.parties && <span className="ml-2 text-xs font-normal text-muted">{item.parties.name}</span>}
        </span>
        <span className="flex flex-wrap items-center gap-1.5">
          <Badge>{PARTY_TYPE_LABEL[item.content_type]}</Badge>
          {item.is_cancelled && <Badge tone="danger">취소됨</Badge>}
          {conflict && !item.is_cancelled && <Badge tone="warn">시간 겹침</Badge>}
          {myStatus && !item.is_cancelled && <Badge tone={ATTENDANCE_TONE[myStatus]}>{ATTENDANCE_LABEL[myStatus]}</Badge>}
        </span>
      </Link>
      {footer}
    </li>
  )
}

/** 날짜별로 묶은 일정 목록 */
export function GroupedList({ items, conflicts, myStatus, showParty, renderFooter }: {
  items: ListItem[]
  conflicts: Map<string, string[]>
  myStatus?: Map<string, AttendanceStatus>
  showParty?: boolean
  renderFooter?: (item: ListItem) => ReactNode
}) {
  const groups = new Map<string, ListItem[]>()
  for (const it of items) {
    const k = dayKey(it.start_at)
    groups.set(k, [...(groups.get(k) ?? []), it])
  }
  return (
    <div className="flex flex-col gap-6">
      {[...groups.entries()].map(([k, list]) => (
        <section key={k} aria-label={k}>
          <h3 className={cn('mb-1 text-sm font-bold', k === todayKey() ? 'text-gold' : 'text-ink')}>
            {formatSeoul(`${k}T12:00:00+09:00`, 'M월 d일')} ({WEEKDAY_SHORT[weekdayOf(k)]}){k === todayKey() && ' · 오늘'}
          </h3>
          <ul>
            {list.map((it) => (
              <ScheduleRow key={it.id} item={it} showParty={showParty} conflict={conflicts.has(it.id)} myStatus={myStatus?.get(it.id)} footer={renderFooter?.(it)} />
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

/** 월 달력: 칸을 누르면 그 날짜가 선택되고, 일정은 아래 목록에서 봅니다. (모바일에서도 칸이 터지지 않도록 점으로 표시) */
export function MonthGrid({ anchor, selected, items, onSelect }: {
  anchor: string
  selected: string
  items: ListItem[]
  onSelect: (key: string) => void
}) {
  const byDay = new Map<string, ListItem[]>()
  for (const it of items) {
    const k = dayKey(it.start_at)
    byDay.set(k, [...(byDay.get(k) ?? []), it])
  }
  const today = todayKey()
  const month = anchor.slice(0, 7)
  return (
    <div role="grid" aria-label={`${anchor.slice(0, 4)}년 ${Number(anchor.slice(5, 7))}월`} className="border-l border-t border-elevated">
      <div role="row" className="grid grid-cols-7">
        {WEEKDAY_SHORT.map((w, i) => (
          <div key={w} role="columnheader" className={cn('border-b border-r border-elevated py-2 text-center text-xs', i === 0 ? 'text-danger' : i === 6 ? 'text-gold' : 'text-muted')}>{w}</div>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {monthGrid(anchor).map((k) => {
          const list = byDay.get(k) ?? []
          const live = list.filter((i) => !i.is_cancelled)
          return (
            <button key={k} type="button" role="gridcell" aria-selected={k === selected}
              aria-label={`${k}, 일정 ${live.length}개`} onClick={() => onSelect(k)}
              className={cn('flex min-h-14 cursor-pointer flex-col items-stretch gap-1 border-b border-r border-elevated p-1.5 text-left sm:min-h-24',
                k === selected ? 'bg-elevated' : 'hover:bg-surface', !k.startsWith(month) && 'opacity-40')}>
              <span className={cn('text-xs tabular-nums', k === today ? 'font-bold text-gold' : 'text-ink')}>{Number(k.slice(8))}</span>
              <span className="hidden flex-col gap-0.5 sm:flex">
                {live.slice(0, 2).map((i) => (
                  <span key={i.id} className="truncate rounded-sm bg-surface px-1 text-xs text-ink">{formatSeoul(i.start_at, 'HH:mm')} {i.title}</span>
                ))}
                {live.length > 2 && <span className="px-1 text-xs text-muted">+{live.length - 2}</span>}
              </span>
              {live.length > 0 && <span className="flex gap-0.5 sm:hidden" aria-hidden>{live.slice(0, 3).map((i) => <span key={i.id} className="size-1.5 rounded-full bg-gold" />)}</span>}
            </button>
          )
        })}
      </div>
    </div>
  )
}

export function weekKeys(anchor: string) {
  const start = addDays(anchor, -weekdayOf(anchor))
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}
