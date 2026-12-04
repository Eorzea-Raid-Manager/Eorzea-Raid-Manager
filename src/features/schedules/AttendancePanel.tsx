import { useState } from 'react'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { SelectInput, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { ATTENDANCE_LABEL, ATTENDANCE_TONE } from '@/lib/labels'
import { attendanceCounts, isAttendanceClosed, isoToKstInput, kstInputToIso } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import type { Attendance, AttendanceStatus, PartyMember, Schedule } from '@/types/db'
import { useAttendance, useAttendanceHistory, useCloseAttendance, useRespondAttendance, useSetMemberAttendance } from './api'

const SELF_STATUSES: AttendanceStatus[] = ['AVAILABLE', 'PARTIAL', 'UNAVAILABLE']
const memberName = (m: PartyMember) => m.profiles?.nickname ?? '알 수 없음'

type Props = { schedule: Schedule; members: PartyMember[]; userId: string; canManage: boolean }

export function AttendancePanel({ schedule, members, userId, canManage }: Props) {
  const rows = useAttendance(schedule.id)
  const closeMut = useCloseAttendance(schedule.id)
  const toast = useToast()
  const [showHistory, setShowHistory] = useState(false)
  const history = useAttendanceHistory(schedule.id, showHistory)

  const byUser = new Map((rows.data ?? []).map((r) => [r.user_id, r]))
  const counts = attendanceCounts(members.map((m) => m.user_id), rows.data ?? [])
  const closed = isAttendanceClosed(schedule.attendance_deadline)
  const ended = new Date(schedule.end_at) < new Date()
  const lockedReason = schedule.is_cancelled ? '취소된 일정이라 응답할 수 없어요.' : ended ? '이미 끝난 일정이에요.' : closed ? '참석 응답이 마감됐어요. 변경이 필요하면 공대장이나 관리자에게 요청해 주세요.' : null

  const toggleClose = async () => {
    try { await closeMut.mutateAsync(!closed); toast.success(closed ? '참석 마감을 해제했어요.' : '참석을 마감했어요.') }
    catch (e) { toast.error(toUserMessage(e)) }
  }

  return (
    <section aria-labelledby="att-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="att-title" className="text-lg font-bold">참석</h2>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['AVAILABLE', 'PARTIAL', 'UNAVAILABLE', 'PENDING'] as AttendanceStatus[]).map((s) => (
            <Badge key={s} tone={ATTENDANCE_TONE[s]}>{ATTENDANCE_LABEL[s]} {counts[s]}</Badge>
          ))}
          {canManage && !schedule.is_cancelled && (
            <Button size="sm" variant="secondary" loading={closeMut.isPending} onClick={toggleClose}>{closed ? '마감 해제' : '지금 마감'}</Button>
          )}
        </div>
      </div>
      {schedule.attendance_deadline && (
        <p className="-mt-3 text-sm text-muted">{closed ? '마감됨' : '마감'}: {formatSeoul(schedule.attendance_deadline, 'M월 d일 HH:mm')}</p>
      )}

      <MyResponse schedule={schedule} mine={byUser.get(userId)} lockedReason={lockedReason} />

      <div>
        <h3 className="mb-1 text-sm font-bold text-muted">공대원 응답</h3>
        <ul>
          {members.map((m) => (
            <MemberRow key={m.user_id} schedule={schedule} member={m} row={byUser.get(m.user_id)} canManage={canManage && !schedule.is_cancelled} />
          ))}
        </ul>
      </div>

      <div>
        <button type="button" className="cursor-pointer text-sm text-gold hover:text-ink" onClick={() => setShowHistory((v) => !v)} aria-expanded={showHistory}>
          {showHistory ? '응답 변경 이력 접기' : '응답 변경 이력 보기'}
        </button>
        {showHistory && (
          history.isLoading ? <p className="mt-2 text-sm text-muted">불러오는 중…</p> :
          (history.data ?? []).length === 0 ? <p className="mt-2 text-sm text-muted">변경 이력이 없어요.</p> : (
            <ul className="mt-2 text-sm">
              {history.data!.map((h) => {
                const who = members.find((m) => m.user_id === h.user_id)
                const by = h.changed_by && h.changed_by !== h.user_id ? members.find((m) => m.user_id === h.changed_by) : null
                return (
                  <li key={h.id} className="flex flex-wrap gap-x-3 border-t border-elevated py-2 first:border-t-0">
                    <span className="w-24 tabular-nums text-muted">{formatSeoul(h.changed_at, 'M/d HH:mm')}</span>
                    <span>{who ? memberName(who) : '탈퇴한 공대원'}: {ATTENDANCE_LABEL[h.from_status]} → {ATTENDANCE_LABEL[h.to_status]}</span>
                    {by && <span className="text-muted">({memberName(by)}이(가) 변경)</span>}
                  </li>
                )
              })}
            </ul>
          )
        )}
      </div>
    </section>
  )
}

function MyResponse({ schedule, mine, lockedReason }: { schedule: Schedule; mine?: Attendance; lockedReason: string | null }) {
  const respond = useRespondAttendance(schedule.id)
  const toast = useToast()
  const [status, setStatus] = useState<AttendanceStatus | null>(mine && mine.status !== 'PENDING' ? mine.status : null)
  const [arrival, setArrival] = useState(mine?.expected_arrival_at ? isoToKstInput(mine.expected_arrival_at) : isoToKstInput(schedule.start_at))
  const [leave, setLeave] = useState(mine?.expected_leave_at ? isoToKstInput(mine.expected_leave_at) : isoToKstInput(schedule.end_at))
  const [reason, setReason] = useState(mine?.reason ?? '')

  const save = async () => {
    if (!status) return
    if (status === 'PARTIAL' && kstInputToIso(leave) <= kstInputToIso(arrival)) { toast.error('도착 시각은 퇴장 시각보다 앞이어야 해요.'); return }
    try {
      await respond.mutateAsync({ status, arrival: status === 'PARTIAL' ? kstInputToIso(arrival) : null, leave: status === 'PARTIAL' ? kstInputToIso(leave) : null, reason })
      toast.success(`응답을 '${ATTENDANCE_LABEL[status]}'으로 저장했어요.`)
    } catch (e) { toast.error(toUserMessage(e)) }
  }

  return (
    <fieldset disabled={!!lockedReason} className="flex flex-col gap-4 border border-elevated p-4 disabled:opacity-70">
      <legend className="px-1 text-sm font-medium">내 응답 {mine && mine.status !== 'PENDING' && <Badge tone={ATTENDANCE_TONE[mine.status]}>{ATTENDANCE_LABEL[mine.status]}</Badge>}</legend>
      {lockedReason && <p className="text-sm text-warn">{lockedReason}</p>}
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="참석 여부">
        {SELF_STATUSES.map((s) => (
          <button key={s} type="button" role="radio" aria-checked={status === s} onClick={() => setStatus(s)}
            className={`min-h-11 cursor-pointer rounded-md border px-4 text-sm disabled:cursor-not-allowed ${status === s ? 'border-gold text-gold' : 'border-elevated text-muted hover:text-ink'}`}>{ATTENDANCE_LABEL[s]}</button>
        ))}
      </div>
      {status === 'PARTIAL' && (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextInput label="도착 예정" type="datetime-local" value={arrival} onChange={(e) => setArrival(e.target.value)} />
          <TextInput label="퇴장 예정" type="datetime-local" value={leave} onChange={(e) => setLeave(e.target.value)} />
        </div>
      )}
      <TextInput label="사유 (선택)" value={reason} maxLength={200} placeholder="예: 야근으로 30분 늦어요" onChange={(e) => setReason(e.target.value)} />
      <div><Button onClick={save} loading={respond.isPending} disabled={!status}>응답 저장</Button></div>
    </fieldset>
  )
}

function MemberRow({ schedule, member, row, canManage }: { schedule: Schedule; member: PartyMember; row?: Attendance; canManage: boolean }) {
  const setAtt = useSetMemberAttendance(schedule.id)
  const toast = useToast()
  const status = row?.status ?? 'PENDING'

  const change = async (next: AttendanceStatus) => {
    try {
      await setAtt.mutateAsync({
        userId: member.user_id, status: next, reason: row?.reason ?? '',
        arrival: next === 'PARTIAL' ? (row?.expected_arrival_at ?? schedule.start_at) : null,
        leave: next === 'PARTIAL' ? (row?.expected_leave_at ?? schedule.end_at) : null,
      })
      toast.success(`${memberName(member)}님의 응답을 바꿨어요.`)
    } catch (e) { toast.error(toUserMessage(e)) }
  }

  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-elevated py-2.5 first:border-t-0">
      <span className="w-32 shrink-0 truncate font-medium">{memberName(member)}</span>
      <Badge tone={ATTENDANCE_TONE[status]}>{ATTENDANCE_LABEL[status]}</Badge>
      <span className="min-w-0 basis-full text-sm text-muted sm:basis-0 sm:flex-1">
        {status === 'PARTIAL' && row?.expected_arrival_at && `${formatSeoul(row.expected_arrival_at, 'HH:mm')}–${row.expected_leave_at ? formatSeoul(row.expected_leave_at, 'HH:mm') : ''} `}
        {row?.reason}
      </span>
      {canManage && (
        <div className="w-full sm:w-32">
          <SelectInput label="" aria-label={`${memberName(member)} 응답 변경`} value={status} disabled={setAtt.isPending} onChange={(e) => change(e.target.value as AttendanceStatus)} className="min-h-9">
            {(['AVAILABLE', 'PARTIAL', 'UNAVAILABLE', 'PENDING'] as AttendanceStatus[]).map((s) => <option key={s} value={s}>{ATTENDANCE_LABEL[s]}</option>)}
          </SelectInput>
        </div>
      )}
    </li>
  )
}
