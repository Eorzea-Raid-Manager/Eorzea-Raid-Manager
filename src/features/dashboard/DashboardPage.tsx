import { useMemo } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { buttonClass } from '@/components/ui/Button'
import { useAuth } from '@/features/auth/AuthProvider'
import { useMyParties } from '@/features/parties/api'
import { GroupedList } from '@/features/schedules/ScheduleViews'
import { useMyAttendance, useMySchedules } from '@/features/schedules/api'
import { addDays, dayRange, findConflicts, isAttendanceClosed, todayKey } from '@/lib/schedule'
import { PARTY_TYPE_LABEL, ROLE_LABEL } from '@/lib/labels'
import type { AttendanceStatus } from '@/types/db'

export function DashboardPage() {
  const { user } = useAuth()
  const userId = user!.id
  const today = todayKey()
  const range = dayRange(today, addDays(today, 15))
  const schedules = useMySchedules(range.from, range.to)
  const attendance = useMyAttendance(userId, range.from, range.to)
  const parties = useMyParties(userId)

  const upcoming = useMemo(() => (schedules.data ?? []).filter((s) => new Date(s.end_at) > new Date()), [schedules.data])
  const conflicts = useMemo(() => findConflicts(upcoming), [upcoming])
  const myStatus = useMemo(() => new Map<string, AttendanceStatus>((attendance.data ?? []).map((a) => [a.schedule_id, a.status])), [attendance.data])
  const needResponse = upcoming.filter((s) => !s.is_cancelled && !isAttendanceClosed(s.attendance_deadline) && (myStatus.get(s.id) ?? 'PENDING') === 'PENDING')
  const loading = schedules.isLoading || attendance.isLoading || parties.isLoading
  const error = schedules.error ?? attendance.error ?? parties.error

  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="대시보드" description="앞으로 2주간 내 공대 일정이에요."
        actions={<Link to="/calendar" className={buttonClass('secondary')}>내 캘린더</Link>} />

      {loading ? <LoadingBlock /> : error ? <ErrorNotice error={error} onRetry={() => { schedules.refetch(); attendance.refetch(); parties.refetch() }} /> : (
        <>
          {(parties.data ?? []).length === 0 ? (
            <EmptyState title="아직 소속된 공대가 없어요" description="공대를 만들거나 초대 링크로 가입하면 일정이 여기에 모여요."
              action={<Link to="/parties/new" className={buttonClass('primary')}>공대 만들기</Link>} />
          ) : (
            <>
              <dl className="grid max-w-2xl grid-cols-3 border-y border-elevated">
                {[
                  ['예정 일정', upcoming.filter((s) => !s.is_cancelled).length, 'text-ink'],
                  ['응답 필요', needResponse.length, needResponse.length ? 'text-warn' : 'text-ink'],
                  ['시간 겹침', conflicts.size, conflicts.size ? 'text-warn' : 'text-ink'],
                ].map(([label, n, tone]) => (
                  <div key={label as string} className="border-r border-elevated px-4 py-4 last:border-r-0">
                    <dt className="text-xs text-muted">{label}</dt>
                    <dd className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{n}</dd>
                  </div>
                ))}
              </dl>

              {needResponse.length > 0 && (
                <section aria-labelledby="need-title">
                  <h2 id="need-title" className="mb-3 text-lg font-bold">참석 응답이 필요해요</h2>
                  <GroupedList items={needResponse} conflicts={conflicts} myStatus={myStatus} showParty />
                </section>
              )}

              <section aria-labelledby="up-title">
                <h2 id="up-title" className="mb-3 text-lg font-bold">다가오는 일정</h2>
                {upcoming.length === 0
                  ? <p className="text-sm text-muted">2주 안에 예정된 일정이 없어요.</p>
                  : <GroupedList items={upcoming} conflicts={conflicts} myStatus={myStatus} showParty />}
                {conflicts.size > 0 && <p className="mt-4 text-sm text-warn">‘시간 겹침’은 서로 다른 공대의 일정이 같은 시간대에 잡혔다는 뜻이에요. 한쪽에 불참 응답을 하거나 공대장과 조율해 보세요.</p>}
              </section>

              <section aria-labelledby="mp-title">
                <h2 id="mp-title" className="mb-3 text-lg font-bold">내 공대</h2>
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
        </>
      )}
    </div>
  )
}
