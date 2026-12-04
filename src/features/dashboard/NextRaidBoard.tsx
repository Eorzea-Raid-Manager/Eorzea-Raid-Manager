import { useMemo } from 'react'
import { Link } from 'react-router'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { RaidBoardView } from '@/features/raidboard/RaidBoardView'
import { useJobs, useMembers } from '@/features/parties/api'
import { schedulePath } from '@/features/schedules/ScheduleViews'
import { useAttendance, useRoster, useRosterPositions } from '@/features/schedules/api'
import { buildBoardRows, timeLeft } from '@/lib/raidBoard'
import { WEEKDAY_SHORT, dayKey, weekdayOf } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import type { ScheduleWithParty } from '@/types/db'

/** 대시보드에서 가장 가까운 일정 한 건의 응답 현황을 상황판으로 보여 줍니다. */
export function NextRaidBoard({ schedule, userId }: { schedule: ScheduleWithParty; userId: string }) {
  const partyId = schedule.party_id
  const members = useMembers(partyId)
  const attendance = useAttendance(schedule.id)
  const roster = useRoster(schedule.id)
  const positions = useRosterPositions()
  const jobs = useJobs()

  const rows = useMemo(() => {
    if (!members.data || !attendance.data || !roster.data || !positions.data || !jobs.data) return null
    return buildBoardRows({
      positions: positions.data, roster: roster.data, attendance: attendance.data, members: members.data, jobs: jobs.data,
      meId: userId, fmtTime: (iso) => formatSeoul(iso, 'HH:mm'),
    })
  }, [members.data, attendance.data, roster.data, positions.data, jobs.data, userId])

  const queries = [members, attendance, roster, positions, jobs]
  const error = queries.find((q) => q.error)?.error
  const retry = () => queries.forEach((q) => q.refetch())

  const day = dayKey(schedule.start_at)
  const when = `${WEEKDAY_SHORT[weekdayOf(day)]} ${formatSeoul(schedule.start_at, 'MM.dd HH:mm')} – ${formatSeoul(schedule.end_at, 'HH:mm')}`

  return (
    <section aria-labelledby="board-title">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="board-title" className="text-base font-bold">다음 레이드 상황판</h2>
        <Link to={schedulePath(schedule)} className="text-sm text-gold hover:text-ink">일정 열기 →</Link>
      </div>
      {error ? <ErrorNotice error={error} onRetry={retry} />
        : !rows ? <LoadingBlock />
        : rows.length === 0 ? <p className="text-sm text-muted">아직 공대원이 없어 보여 줄 응답이 없어요.</p>
        : <RaidBoardView rows={rows} party={schedule.parties?.name ?? ''} title={schedule.title} when={when} left={timeLeft(schedule.start_at, schedule.end_at)} />}
    </section>
  )
}
