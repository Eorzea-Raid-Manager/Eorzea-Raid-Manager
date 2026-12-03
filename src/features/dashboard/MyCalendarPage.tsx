import { useMemo } from 'react'
import { useSearchParams } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button } from '@/components/ui/Button'
import { CalendarSubscribe } from '@/features/calendar/CalendarSubscribe'
import { useAuth } from '@/features/auth/AuthProvider'
import { GroupedList, MonthGrid } from '@/features/schedules/ScheduleViews'
import { useMyAttendance, useMySchedules } from '@/features/schedules/api'
import { addDays, addMonths, dayKey, dayRange, findConflicts, monthGrid, monthStartKey, todayKey } from '@/lib/schedule'
import type { AttendanceStatus } from '@/types/db'

/** 내가 속한 모든 공대의 일정을 한 달력에. 서로 다른 공대 일정이 겹치면 표시합니다. */
export function MyCalendarPage() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const anchor = /^\d{4}-\d{2}-\d{2}$/.test(params.get('d') ?? '') ? params.get('d')! : todayKey()
  const grid = monthGrid(anchor)
  const range = dayRange(grid[0], addDays(grid[41], 1))
  const schedules = useMySchedules(user!.id, range.from, range.to)
  const attendance = useMyAttendance(user!.id, range.from, range.to)
  const items = useMemo(() => schedules.data ?? [], [schedules.data])
  const conflicts = useMemo(() => findConflicts(items), [items])
  const myStatus = useMemo(() => new Map<string, AttendanceStatus>((attendance.data ?? []).map((a) => [a.schedule_id, a.status])), [attendance.data])
  const dayItems = items.filter((i) => dayKey(i.start_at) === anchor)
  const go = (d: string) => setParams({ d }, { replace: true })
  const monthConflicts = items.filter((i) => conflicts.has(i.id) && dayKey(i.start_at).startsWith(anchor.slice(0, 7))).length

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="내 캘린더" description="소속된 모든 공대의 일정을 한눈에 봐요." />
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-bold">{anchor.slice(0, 4)}년 {Number(anchor.slice(5, 7))}월</h2>
        <div className="flex gap-1">
          <Button variant="secondary" size="sm" onClick={() => go(addMonths(monthStartKey(anchor), -1))}>이전</Button>
          <Button variant="secondary" size="sm" onClick={() => go(todayKey())}>오늘</Button>
          <Button variant="secondary" size="sm" onClick={() => go(addMonths(monthStartKey(anchor), 1))}>다음</Button>
        </div>
      </div>
      {monthConflicts > 0 && <p className="text-sm text-warn">이번 달에 시간이 겹치는 일정이 {monthConflicts}개 있어요.</p>}
      {schedules.isLoading || attendance.isLoading ? <LoadingBlock /> : schedules.error || attendance.error
        ? <ErrorNotice error={schedules.error ?? attendance.error} onRetry={() => { schedules.refetch(); attendance.refetch() }} /> : (
          <>
            <MonthGrid anchor={anchor} selected={anchor} items={items} onSelect={go} />
            {dayItems.length === 0
              ? <EmptyState title="이 날은 일정이 없어요" />
              : <GroupedList items={dayItems} conflicts={conflicts} myStatus={myStatus} showParty />}
          </>
        )}
      <CalendarSubscribe />
    </div>
  )
}
