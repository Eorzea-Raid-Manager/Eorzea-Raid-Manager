import { useMemo } from 'react'
import { Link } from 'react-router'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { RaidBoardView } from '@/features/raidboard/RaidBoardView'
import { useJobs, useMembers } from '@/features/parties/api'
import { schedulePath } from '@/features/schedules/ScheduleViews'
import { useAttendance, useRespondAttendance, useRoster, useRosterPositions } from '@/features/schedules/api'
import { toUserMessage } from '@/lib/errors'
import { ATTENDANCE_LABEL, ATTENDANCE_TONE } from '@/lib/labels'
import { buildBoardRows, timeLeft } from '@/lib/raidBoard'
import { WEEKDAY_SHORT, dayKey, isAttendanceClosed, weekdayOf } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import type { AttendanceStatus, ScheduleWithParty } from '@/types/db'

/** 상황판 아래에서 내 응답을 바로 바꿉니다. 부분 참석이나 사유는 일정 화면에서 남깁니다. */
function MyResponse({ schedule, status }: { schedule: ScheduleWithParty; status: AttendanceStatus }) {
  const toast = useToast()
  const respond = useRespondAttendance(schedule.id)
  const closed = isAttendanceClosed(schedule.attendance_deadline)
  const send = async (next: 'AVAILABLE' | 'UNAVAILABLE') => {
    try {
      await respond.mutateAsync({ status: next, arrival: null, leave: null, reason: '' })
      toast.success(`응답을 '${ATTENDANCE_LABEL[next]}'으로 저장했어요.`)
    } catch (e) { toast.error(toUserMessage(e)) }
  }
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-sm font-medium">내 응답</span>
      <Badge tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</Badge>
      {closed ? <span className="text-xs text-muted">응답이 마감됐어요.</span> : (
        <>
          <Button size="sm" variant={status === 'AVAILABLE' ? 'primary' : 'secondary'} aria-pressed={status === 'AVAILABLE'}
            disabled={respond.isPending || status === 'AVAILABLE'} onClick={() => send('AVAILABLE')}>참석</Button>
          <Button size="sm" variant={status === 'UNAVAILABLE' ? 'danger' : 'secondary'} aria-pressed={status === 'UNAVAILABLE'}
            disabled={respond.isPending || status === 'UNAVAILABLE'} onClick={() => send('UNAVAILABLE')}>불참</Button>
          <Link to={schedulePath(schedule)} className="text-xs text-muted hover:text-ink">부분 참석·사유는 일정 화면에서</Link>
        </>
      )}
    </div>
  )
}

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

  const myStatus: AttendanceStatus = attendance.data?.find((a) => a.user_id === userId)?.status ?? 'PENDING'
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
        : <RaidBoardView rows={rows} party={schedule.parties?.name ?? ''} title={schedule.title} when={when} left={timeLeft(schedule.start_at, schedule.end_at)}
          footer={<MyResponse schedule={schedule} status={myStatus} />} />}
    </section>
  )
}
