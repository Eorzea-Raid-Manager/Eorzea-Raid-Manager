import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { PartyNotice } from '@/features/dashboard/PartyNotice'
import { useJobs, useMembers, usePermissions } from '@/features/parties/api'
import { LootStrip } from '@/features/raidboard/LootStrip'
import { RaidBoardView } from '@/features/raidboard/RaidBoardView'
import { useLoot } from '@/features/loot/api'
import { schedulePath } from '@/features/schedules/ScheduleViews'
import {
  useAttendance, useAttendanceHistory, useReadyCheckLog, useRespondAttendance, useRoster, useRosterPositions, useSendReadyCheck,
} from '@/features/schedules/api'
import { toUserMessage } from '@/lib/errors'
import { ATTENDANCE_LABEL, ATTENDANCE_TONE } from '@/lib/labels'
import { can } from '@/lib/permissions'
import { buildBoardRows, deadlineLabel, recentResponses, summarizeLoot, timeLeft } from '@/lib/raidBoard'
import { WEEKDAY_SHORT, addDays, dayKey, isAttendanceClosed, todayKey, weekdayOf } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import type { AttendanceStatus, ScheduleWithParty } from '@/types/db'

/** 준비 확인은 일정마다 이 시간에 한 번만 보낼 수 있습니다. (서버 규칙과 같습니다) */
const COOLDOWN_MS = 60 * 60 * 1000

/** 쿨다운이 남아 있는 동안만 30초마다 현재 시각을 갱신합니다. */
function useNow(active: boolean) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 30_000)
    return () => clearInterval(id)
  }, [active])
  return now
}

/** 내 응답 창: 참석·불참을 바로 바꿉니다. 부분 참석이나 사유는 일정 화면에서 남깁니다. */
function MyResponse({ schedule, status, deadline }: { schedule: ScheduleWithParty; status: AttendanceStatus; deadline: string }) {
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
    <div className="flex flex-col gap-3 px-4 pb-4 pt-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-muted">현재 응답</span>
        <Badge tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</Badge>
      </div>
      {closed ? <p className="text-sm text-muted">응답이 마감됐어요.</p> : (
        <div className="grid grid-cols-2 gap-2">
          <Button variant={status === 'AVAILABLE' ? 'primary' : 'secondary'} aria-pressed={status === 'AVAILABLE'}
            disabled={respond.isPending || status === 'AVAILABLE'} onClick={() => send('AVAILABLE')}>참석</Button>
          <Button variant={status === 'UNAVAILABLE' ? 'danger' : 'secondary'} aria-pressed={status === 'UNAVAILABLE'}
            disabled={respond.isPending || status === 'UNAVAILABLE'} onClick={() => send('UNAVAILABLE')}>불참</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <Link to={schedulePath(schedule)} className="py-1.5 text-xs text-gold hover:text-ink">부분 참석·사유는 일정 화면에서 →</Link>
        <span className="text-xs text-muted">응답 마감 <span className="font-mono text-ink">{deadline}</span></span>
      </div>
    </div>
  )
}

/** 준비 확인 보내기: 공대장·참석 관리 권한자에게만 보이고, 일정마다 1시간에 한 번만 보낼 수 있습니다. */
function SendReadyCheck({ schedule, waiting }: { schedule: ScheduleWithParty; waiting: number }) {
  const toast = useToast()
  const log = useReadyCheckLog(schedule.id, true)
  const send = useSendReadyCheck(schedule.id)
  const [confirm, setConfirm] = useState(false)
  const last = log.data ? new Date(log.data.sent_at).getTime() : null
  const cooling = last !== null && last + COOLDOWN_MS > Date.now()
  const now = useNow(cooling) // 쿨다운이 끝날 때까지 30초마다 다시 그려 남은 시간을 갱신합니다.
  const leftMin = last !== null ? Math.max(Math.ceil((last + COOLDOWN_MS - now) / 60_000), 1) : 0

  const run = async () => {
    try {
      const r = await send.mutateAsync()
      setConfirm(false)
      if (r.pending_count === 0) toast.success('모두 응답해서 보낼 사람이 없어요.')
      else if (r.notified_count === 0) toast.success('보낼 수 있는 사람이 없어요. 대기 중인 사람이 모두 알림을 껐어요.')
      else toast.success(r.notified_count < r.pending_count
        ? `${r.notified_count}명에게 보냈어요. 알림을 끈 ${r.pending_count - r.notified_count}명은 제외했어요.`
        : `${r.notified_count}명에게 보냈어요.`)
    } catch (e) { setConfirm(false); toast.error(toUserMessage(e)) }
  }

  if (waiting === 0 && !cooling) return null
  return (
    <div>
      {cooling ? (
        <>
          <Button variant="secondary" className="w-full" disabled>준비 확인 다시 보내기<span className="font-mono text-ink"> {leftMin}분 뒤</span></Button>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">
            마지막 전송 {formatSeoul(log.data!.sent_at, 'HH:mm')} · {log.data!.notified}명에게 보냄. 연속 전송은 1시간에 한 번만 돼요.
          </p>
        </>
      ) : (
        <>
          <Button className="w-full" disabled={log.isLoading || send.isPending} onClick={() => setConfirm(true)}>대기 중 {waiting}명에게 준비 확인 보내기</Button>
          <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">앱 알림과 연동한 디스코드 DM으로 갑니다. 알림을 끈 사람은 제외돼요.</p>
        </>
      )}
      <ConfirmDialog open={confirm} title="준비 확인을 보낼까요?" confirmLabel="보내기" loading={send.isPending} onConfirm={run} onCancel={() => setConfirm(false)}>
        아직 응답하지 않은 {waiting}명에게 알림을 보내요. 일정마다 1시간에 한 번만 보낼 수 있어요.
      </ConfirmDialog>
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
  const permissions = usePermissions(partyId)
  // 아래 둘은 없어도 상황판은 보여 줍니다.
  const history = useAttendanceHistory(schedule.id, true)
  const loot = useLoot(partyId)

  const rows = useMemo(() => {
    if (!members.data || !attendance.data || !roster.data || !positions.data || !jobs.data) return null
    return buildBoardRows({
      positions: positions.data, roster: roster.data, attendance: attendance.data, members: members.data, jobs: jobs.data,
      meId: userId, fmtTime: (iso) => formatSeoul(iso, 'HH:mm'),
    })
  }, [members.data, attendance.data, roster.data, positions.data, jobs.data, userId])

  const recent = useMemo(() => {
    if (!history.data || !members.data || !attendance.data) return undefined
    return recentResponses(history.data, members.data, attendance.data, (iso) => formatSeoul(iso, 'HH:mm'))
  }, [history.data, members.data, attendance.data])

  const today = todayKey()
  const lootSummary = useMemo(() => {
    if (!loot.data) return null
    return summarizeLoot(loot.data, addDays(today, -((weekdayOf(today) + 6) % 7))) // 이번 주 월요일부터
  }, [loot.data, today])

  const queries = [members, attendance, roster, positions, jobs]
  const error = queries.find((q) => q.error)?.error
  const retry = () => queries.forEach((q) => q.refetch())

  const myRole = members.data?.find((m) => m.user_id === userId)?.role
  const myStatus: AttendanceStatus = attendance.data?.find((a) => a.user_id === userId)?.status ?? 'PENDING'
  const closed = isAttendanceClosed(schedule.attendance_deadline)
  const canSend = can(myRole, permissions.data, 'ATTENDANCE_MANAGE') && !schedule.is_cancelled && !closed
  const waiting = rows ? rows.filter((r) => r.state === 'PENDING' && !r.me).length : 0
  const day = dayKey(schedule.start_at)
  const when = `${WEEKDAY_SHORT[weekdayOf(day)]} ${formatSeoul(schedule.start_at, 'MM.dd HH:mm')} – ${formatSeoul(schedule.end_at, 'HH:mm')}`
  const deadline = deadlineLabel(schedule.attendance_deadline, today, addDays(today, 1), formatSeoul)

  return (
    <section aria-labelledby="board-title">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="board-title" className="text-base font-bold">다음 레이드 상황판</h2>
        <Link to={schedulePath(schedule)} className="text-sm text-gold hover:text-ink">일정 열기 →</Link>
      </div>
      {error ? <ErrorNotice error={error} onRetry={retry} />
        : !rows ? <LoadingBlock />
        : rows.length === 0 ? <p className="text-sm text-muted">아직 공대원이 없어 보여 줄 응답이 없어요.</p>
        : (
          <RaidBoardView
            rows={rows} party={schedule.parties?.name ?? ''} title={schedule.title} when={when}
            startMs={new Date(schedule.start_at).getTime()} endMs={new Date(schedule.end_at).getTime()}
            left={timeLeft(schedule.start_at, schedule.end_at)} deadline={deadline}
            notice={<PartyNotice partyId={partyId} />}
            mySlot={<MyResponse schedule={schedule} status={myStatus} deadline={deadline} />}
            sendSlot={canSend ? <SendReadyCheck schedule={schedule} waiting={waiting} /> : undefined}
            recent={recent} recentAction={<Link to={schedulePath(schedule)} className="text-xs text-gold hover:text-ink">전체 보기 →</Link>}
            bottom={lootSummary ? (
              <LootStrip {...lootSummary} action={<Link to={`/parties/${partyId}/loot`} className="shrink-0 py-1.5 text-[13px] text-gold hover:text-ink">분배 체크시트 열기 →</Link>} />
            ) : undefined}
          />
        )}
    </section>
  )
}
