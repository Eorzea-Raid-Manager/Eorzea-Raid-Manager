import { useMemo, useState } from 'react'
import { Link } from 'react-router'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button, buttonClass } from '@/components/ui/Button'
import { useAuth } from '@/features/auth/AuthProvider'
import { NextRaidBoard } from '@/features/dashboard/NextRaidBoard'
import { useMyParties } from '@/features/parties/api'
import { schedulePath } from '@/features/schedules/ScheduleViews'
import { useMyAttendance, useMySchedules, useRespondAttendance } from '@/features/schedules/api'
import { PARTY_TYPE_LABEL, ROLE_LABEL } from '@/lib/labels'
import { addDays, dayKey, dayRange, findConflicts, isAttendanceClosed, todayKey, WEEKDAY_SHORT, weekdayOf } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { AttendanceStatus, ScheduleWithParty } from '@/types/db'

const STATUS_TEXT: Record<AttendanceStatus, string> = { AVAILABLE: '참석', PARTIAL: '부분 참석', UNAVAILABLE: '불참', PENDING: '내 응답 없음' }
const STATUS_TONE: Record<AttendanceStatus, string> = { AVAILABLE: 'text-ok', PARTIAL: 'text-warn', UNAVAILABLE: 'text-danger', PENDING: 'text-warn' }

const md = (key: string) => formatSeoul(`${key}T12:00:00+09:00`, 'MM.dd')
const hm = (iso: string) => formatSeoul(iso, 'HH:mm')

/** 대시보드에서 상세 화면에 들어가지 않고 바로 참석/불참을 응답합니다. */
function QuickRespond({ s }: { s: ScheduleWithParty }) {
  const respond = useRespondAttendance(s.id)
  const send = (status: 'AVAILABLE' | 'UNAVAILABLE') => respond.mutate({ status, arrival: null, leave: null, reason: '' })
  return (
    <li className="flex flex-wrap items-center gap-x-5 gap-y-2 border-b border-elevated py-3.5">
      <span className="w-40 shrink-0 whitespace-nowrap font-mono text-sm tabular-nums text-muted">
        {md(dayKey(s.start_at))} {WEEKDAY_SHORT[weekdayOf(dayKey(s.start_at))]} {hm(s.start_at)}
      </span>
      <span className="min-w-0 flex-1 basis-56">
        <Link to={schedulePath(s)} className="font-medium text-ink">{s.title}</Link>
        {s.parties && <span className="ml-2 text-sm text-muted">{s.parties.name}</span>}
      </span>
      <span className="flex items-center gap-1.5">
        <Button size="sm" disabled={respond.isPending} onClick={() => send('AVAILABLE')}>참석</Button>
        <Button size="sm" variant="secondary" disabled={respond.isPending} onClick={() => send('UNAVAILABLE')}>불참</Button>
        <Link to={schedulePath(s)} className="px-2 text-sm text-muted" title="부분 참석이나 사유는 일정 화면에서 남겨요">그 외…</Link>
      </span>
      {respond.isError && <span role="alert" className="basis-full text-xs text-danger">응답하지 못했어요. 다시 시도해 주세요.</span>}
    </li>
  )
}

export function DashboardPage() {
  const { user } = useAuth()
  const userId = user!.id
  const today = todayKey()
  const [offset, setOffset] = useState(0)          // 0 = 오늘부터 7일, 1 = 그 다음 7일 …
  const weekStart = addDays(today, offset * 7)
  const days = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i))

  // 주간 표와 "다음 2주" 표를 한 번에 가져옵니다.
  const from = weekStart < today ? weekStart : today
  const to = addDays(weekStart, 7) > addDays(today, 15) ? addDays(weekStart, 7) : addDays(today, 15)
  const range = dayRange(from, to)
  const schedules = useMySchedules(userId, range.from, range.to)
  const attendance = useMyAttendance(userId, range.from, range.to)
  const parties = useMyParties(userId)

  const all = useMemo(() => schedules.data ?? [], [schedules.data])
  const upcoming = useMemo(() => all.filter((s) => new Date(s.end_at) > new Date()), [all])
  const conflicts = useMemo(() => findConflicts(upcoming), [upcoming])
  const myStatus = useMemo(() => new Map<string, AttendanceStatus>((attendance.data ?? []).map((a) => [a.schedule_id, a.status])), [attendance.data])
  const statusOf = (id: string): AttendanceStatus => myStatus.get(id) ?? 'PENDING'
  const needResponse = upcoming.filter((s) => !s.is_cancelled && !isAttendanceClosed(s.attendance_deadline) && statusOf(s.id) === 'PENDING')
  const nextRaid = upcoming.find((s) => !s.is_cancelled)
  const next2weeks = upcoming.filter((s) => dayKey(s.start_at) < addDays(today, 14))
  const loading = schedules.isLoading || attendance.isLoading || parties.isLoading
  const error = schedules.error ?? attendance.error ?? parties.error
  const hasParty = (parties.data ?? []).length > 0

  return (
    <div className="flex flex-col gap-12">
      <header className="flex flex-wrap items-baseline justify-between gap-3">
        <h1 className="text-2xl font-bold tracking-tight">
          {offset === 0 ? '이번 주' : `${offset > 0 ? offset : -offset}주 ${offset > 0 ? '뒤' : '전'}`}
          <span className="ml-3 font-mono text-sm font-normal tabular-nums text-muted">{md(days[0]!)} — {md(days[6]!)}</span>
        </h1>
        <div className="flex items-center gap-4 text-sm">
          <button type="button" onClick={() => setOffset((o) => o - 1)} className="cursor-pointer text-gold hover:text-ink">← 지난 주</button>
          {offset !== 0 && <button type="button" onClick={() => setOffset(0)} className="cursor-pointer text-muted hover:text-ink">오늘</button>}
          <button type="button" onClick={() => setOffset((o) => o + 1)} className="cursor-pointer text-gold hover:text-ink">다음 주 →</button>
        </div>
      </header>

      {loading ? <LoadingBlock /> : error ? <ErrorNotice error={error} onRetry={() => { schedules.refetch(); attendance.refetch(); parties.refetch() }} /> : !hasParty ? (
        <EmptyState title="아직 소속된 공대가 없어요" description="공대를 만들거나 초대 링크로 가입하면 일정이 여기에 모여요."
          action={<Link to="/parties/new" className={buttonClass('primary')}>공대 만들기</Link>} />
      ) : (
        <>
          <section aria-label="주간 일정">
            <div className="grid grid-cols-1 border-t border-[#3a4050] md:grid-cols-7 md:border-l md:border-elevated">
              {days.map((d) => {
                const list = all.filter((s) => dayKey(s.start_at) === d)
                const isToday = d === today
                return (
                  <div key={d} className={cn('border-b border-elevated md:border-r', list.length === 0 && 'max-md:hidden', isToday && 'bg-surface')}>
                    <p className={cn('px-2.5 py-2 text-sm', isToday ? 'font-bold text-gold' : list.length ? 'font-bold' : 'text-muted')}>
                      {WEEKDAY_SHORT[weekdayOf(d)]} <span className="font-mono tabular-nums">{d.slice(8)}</span>{isToday && <span className="ml-1 text-[11px] font-normal">오늘</span>}
                    </p>
                    <ul className="flex min-h-12 flex-col gap-3 px-2.5 pb-3 md:min-h-20">
                      {list.map((s) => (
                        <li key={s.id} className="flex flex-col gap-0.5 text-sm">
                          <span className="font-mono text-xs tabular-nums text-muted">{hm(s.start_at)}</span>
                          <Link to={schedulePath(s)} className={cn('leading-snug text-ink', s.is_cancelled && 'text-muted line-through')}>{s.title}</Link>
                          {s.is_cancelled
                            ? <span className="text-xs text-muted">취소됨</span>
                            : <span className={cn('text-xs', STATUS_TONE[statusOf(s.id)])}>{STATUS_TEXT[statusOf(s.id)]}{conflicts.has(s.id) && ' · 시간 겹침'}</span>}
                        </li>
                      ))}
                    </ul>
                  </div>
                )
              })}
            </div>
          </section>

          {nextRaid && <NextRaidBoard key={nextRaid.id} schedule={nextRaid} userId={userId} />}

          {needResponse.length > 0 && (
            <section aria-labelledby="need-title">
              <h2 id="need-title" className="mb-2 text-base font-bold">응답할 일정 <span className="ml-1 font-mono tabular-nums text-warn">{needResponse.length}</span></h2>
              <ul className="border-t border-[#3a4050]">{needResponse.map((s) => <QuickRespond key={s.id} s={s} />)}</ul>
            </section>
          )}

          <section aria-labelledby="up-title">
            <h2 id="up-title" className="mb-2 text-base font-bold">다음 2주</h2>
            {next2weeks.length === 0 ? <p className="text-sm text-muted">2주 안에 예정된 일정이 없어요.</p> : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[40rem] border-collapse text-sm">
                  <thead>
                    <tr className="border-t border-[#3a4050] border-b border-b-elevated text-left text-muted">
                      <th className="py-2.5 pr-3 font-medium">날짜</th><th className="px-3 py-2.5 font-medium">시간</th>
                      <th className="px-3 py-2.5 font-medium">일정</th><th className="px-3 py-2.5 font-medium">공대</th>
                      <th className="py-2.5 pl-3 font-medium">내 응답</th>
                    </tr>
                  </thead>
                  <tbody>
                    {next2weeks.map((s) => {
                      const st = statusOf(s.id)
                      return (
                        <tr key={s.id} className={cn('border-b border-elevated', s.is_cancelled && 'text-muted')}>
                          <td className="whitespace-nowrap py-3 pr-3 font-mono tabular-nums">{md(dayKey(s.start_at))} {WEEKDAY_SHORT[weekdayOf(dayKey(s.start_at))]}</td>
                          <td className="whitespace-nowrap px-3 py-3 font-mono tabular-nums">{hm(s.start_at)}–{hm(s.end_at)}</td>
                          <td className="px-3 py-3"><Link to={schedulePath(s)} className={cn('text-ink', s.is_cancelled && 'text-muted line-through')}>{s.title}</Link></td>
                          <td className="px-3 py-3 text-muted">{s.parties?.name}</td>
                          <td className={cn('py-3 pl-3', s.is_cancelled ? 'text-muted' : STATUS_TONE[st])}>
                            {s.is_cancelled ? '취소됨' : st === 'PENDING' ? '없음' : STATUS_TEXT[st]}{conflicts.has(s.id) && !s.is_cancelled && <span className="text-warn"> · 겹침</span>}
                          </td>
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {conflicts.size > 0 && <p className="mt-4 text-sm text-warn">‘겹침’은 서로 다른 공대의 일정이 같은 시간대에 잡혔다는 뜻이에요. 한쪽에 불참 응답을 하거나 공대장과 조율해 보세요.</p>}
          </section>

          <section aria-labelledby="mp-title">
            <h2 id="mp-title" className="mb-2 text-base font-bold">내 공대</h2>
            <ul className="divide-y divide-elevated border-y border-elevated">
              {(parties.data ?? []).map(({ party, myRole, memberCount }) => (
                <li key={party.id}>
                  <Link to={`/parties/${party.id}/schedules`} className="flex flex-wrap items-center justify-between gap-2 px-1 py-3 text-ink hover:bg-surface">
                    <span className="font-medium">{party.name}</span>
                    <span className="text-sm text-muted">{PARTY_TYPE_LABEL[party.type]} · {ROLE_LABEL[myRole]} · {memberCount}/{party.max_members}명</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
