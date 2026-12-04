import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button, buttonClass } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { usePartyContext } from '@/features/parties/PartyContext'
import { buildIcs, downloadIcs } from '@/lib/ics'
import { toUserMessage } from '@/lib/errors'
import { PARTY_TYPE_LABEL, SCHEDULE_ACTION_LABEL } from '@/lib/labels'
import { can } from '@/lib/permissions'
import { isoToKstInput, kstInputToIso } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import type { Schedule } from '@/types/db'
import {
  useCopySchedule, useDeleteSchedule, useExtendRecurrence, useSchedule, useScheduleHistory, useSetCancelled,
} from './api'
import { AttendancePanel } from './AttendancePanel'
import { RosterPanel } from './RosterPanel'

export function ScheduleDetailPage() {
  const { scheduleId = '' } = useParams()
  const { party } = usePartyContext()
  const q = useSchedule(scheduleId)
  if (q.isLoading) return <LoadingBlock />
  if (q.error) return <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
  if (!q.data || q.data.party_id !== party.id) {
    return <EmptyState title="일정을 찾을 수 없어요" description="삭제됐거나 다른 공대의 일정이에요."
      action={<Link to={`/parties/${party.id}/schedules`} className={buttonClass('secondary')}>일정 목록으로</Link>} />
  }
  return <Detail schedule={q.data} />
}

function Detail({ schedule }: { schedule: Schedule }) {
  const { party, members, myRole, permissions, userId } = usePartyContext()
  const navigate = useNavigate()
  const toast = useToast()
  const base = `/parties/${party.id}/schedules`
  const archived = !!party.archived_at
  const canEdit = can(myRole, permissions, 'SCHEDULE_EDIT') && !archived
  const canRoster = can(myRole, permissions, 'ROSTER_EDIT') && !archived
  const canAttend = can(myRole, permissions, 'ATTENDANCE_MANAGE') && !archived

  const exportIcs = () => downloadIcs(schedule.title, buildIcs([{
    id: schedule.id, title: schedule.title, start: schedule.start_at, end: schedule.end_at,
    description: [schedule.goal, schedule.description].filter(Boolean).join('\n') || null, cancelled: schedule.is_cancelled,
  }], party.name))

  const setCancelled = useSetCancelled(party.id, schedule.id)
  const del = useDeleteSchedule(party.id, schedule.id)
  const copy = useCopySchedule(party.id, schedule.id)
  const extend = useExtendRecurrence(party.id)

  const [dialog, setDialog] = useState<null | 'cancel' | 'delete' | 'copy'>(null)
  const [reason, setReason] = useState('')
  const [scope, setScope] = useState<'THIS' | 'FOLLOWING'>('THIS')
  const [copyStart, setCopyStart] = useState(isoToKstInput(new Date(new Date(schedule.start_at).getTime() + 7 * 86400000).toISOString()))
  const [copyRoster, setCopyRoster] = useState(true)
  const [showHistory, setShowHistory] = useState(false)
  const history = useScheduleHistory(schedule.id, showHistory)

  const run = async (fn: () => Promise<unknown>, ok: string, after?: () => void) => {
    try { await fn(); toast.success(ok); setDialog(null); after?.() } catch (e) { toast.error(toUserMessage(e)) }
  }

  const rows: Array<[string, string]> = [
    ['일시', `${formatSeoul(schedule.start_at, 'yyyy년 M월 d일 HH:mm')} – ${formatSeoul(schedule.end_at, 'HH:mm')}`],
    ['유형', PARTY_TYPE_LABEL[schedule.content_type]],
    ...(schedule.goal ? [['목표', schedule.goal] as [string, string]] : []),
  ]

  return (
    <div className="flex flex-col gap-10">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <Link to={base} className="text-sm">← 일정 목록</Link>
            <h2 className="mt-2 text-xl font-bold">
              {schedule.title} {schedule.is_cancelled && <Badge tone="danger">취소됨</Badge>} {schedule.recurrence_id && <Badge>반복</Badge>}
            </h2>
            {schedule.is_cancelled && schedule.cancel_reason && <p className="mt-1 text-sm text-danger">취소 사유: {schedule.cancel_reason}</p>}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="secondary" onClick={exportIcs}>캘린더 파일(.ics)</Button>
          {canEdit && (
            <>
              <Link to={`${base}/${schedule.id}/edit`} className={buttonClass('secondary', 'sm')}>수정</Link>
              <Button size="sm" variant="secondary" onClick={() => setDialog('copy')}>복사</Button>
              {schedule.is_cancelled
                ? <Button size="sm" variant="secondary" loading={setCancelled.isPending} onClick={() => run(() => setCancelled.mutateAsync({ cancelled: false }), '취소를 해제했어요.')}>취소 해제</Button>
                : <Button size="sm" variant="secondary" onClick={() => { setReason(''); setDialog('cancel') }}>취소</Button>}
              <Button size="sm" variant="danger" onClick={() => { setScope('THIS'); setDialog('delete') }}>삭제</Button>
            </>
          )}
          </div>
        </div>

        <dl className="grid max-w-3xl gap-x-8 sm:grid-cols-[7rem_1fr]">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="border-t border-elevated py-2.5 text-sm text-muted">{k}</dt>
              <dd className="border-t border-elevated py-2.5 text-sm">{v}</dd>
            </div>
          ))}
          {schedule.reference_url && (
            <div className="contents">
              <dt className="border-t border-elevated py-2.5 text-sm text-muted">참고 링크</dt>
              <dd className="break-all border-t border-elevated py-2.5 text-sm"><a href={schedule.reference_url} target="_blank" rel="noopener noreferrer">{schedule.reference_url}</a></dd>
            </div>
          )}
        </dl>
        {schedule.description && <p className="max-w-3xl whitespace-pre-line text-sm leading-relaxed">{schedule.description}</p>}
        {canEdit && schedule.recurrence_id && (
          <div>
            <Button size="sm" variant="ghost" loading={extend.isPending}
              onClick={() => run(async () => { const n = await extend.mutateAsync(schedule.recurrence_id!); if (n === 0) toast.success('더 만들 일정이 없어요. 종료일까지 이미 생성돼 있어요.') }, '반복 일정을 12주 더 만들었어요.')}>
              이 반복 일정을 12주 더 만들기
            </Button>
          </div>
        )}
      </div>

      <AttendancePanel schedule={schedule} members={members} userId={userId} canManage={canAttend} />
      <RosterPanel schedule={schedule} members={members} canEdit={canRoster} />

      <section aria-labelledby="hist-title">
        <h2 id="hist-title" className="sr-only">일정 변경 이력</h2>
        <button type="button" className="cursor-pointer text-sm text-gold hover:text-ink" aria-expanded={showHistory} onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? '일정 변경 이력 접기' : '일정 변경 이력 보기'}
        </button>
        {showHistory && (history.isLoading ? <p className="mt-2 text-sm text-muted">불러오는 중…</p> : (
          <ul className="mt-2 text-sm">
            {(history.data ?? []).map((h) => {
              const actor = members.find((m) => m.user_id === h.actor_id)
              return (
                <li key={h.id} className="flex flex-wrap gap-x-3 border-t border-elevated py-2 first:border-t-0">
                  <span className="w-24 tabular-nums text-muted">{formatSeoul(h.created_at, 'M/d HH:mm')}</span>
                  <span>{SCHEDULE_ACTION_LABEL[h.action] ?? h.action}</span>
                  <span className="text-muted">{actor?.profiles?.nickname ?? (typeof h.detail?.editor === 'string' ? `${h.detail.editor} (링크)` : '탈퇴한 공대원')}</span>
                </li>
              )
            })}
          </ul>
        ))}
      </section>

      <ConfirmDialog open={dialog === 'cancel'} title="일정을 취소할까요?" confirmLabel="일정 취소" danger loading={setCancelled.isPending}
        onCancel={() => setDialog(null)} onConfirm={() => run(() => setCancelled.mutateAsync({ cancelled: true, reason }), '일정을 취소했어요.')}>
        <p className="mb-3">취소해도 기록은 남고, 나중에 해제할 수 있어요. 공대원은 취소된 일정에 응답할 수 없어요.</p>
        <TextInput label="취소 사유 (선택)" value={reason} maxLength={200} onChange={(e) => setReason(e.target.value)} />
      </ConfirmDialog>

      <ConfirmDialog open={dialog === 'delete'} title="일정을 삭제할까요?" confirmLabel="삭제" danger loading={del.isPending}
        onCancel={() => setDialog(null)} onConfirm={() => run(() => del.mutateAsync(scope), '일정을 삭제했어요.', () => navigate(base))}>
        <p>삭제하면 참석 응답과 로스터도 함께 사라지고 되돌릴 수 없어요. 기록만 남기려면 삭제 대신 취소를 사용하세요.</p>
        {schedule.recurrence_id && (
          <div className="mt-3 flex flex-col">
            <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-ink"><input type="radio" className="accent-gold" checked={scope === 'THIS'} onChange={() => setScope('THIS')} />이번 회차만</label>
            <label className="flex min-h-9 cursor-pointer items-center gap-2.5 text-ink"><input type="radio" className="accent-gold" checked={scope === 'FOLLOWING'} onChange={() => setScope('FOLLOWING')} />이번 회차와 이후 모두 (반복 종료)</label>
          </div>
        )}
      </ConfirmDialog>

      <ConfirmDialog open={dialog === 'copy'} title="일정 복사" confirmLabel="복사해서 만들기" loading={copy.isPending}
        onCancel={() => setDialog(null)}
        onConfirm={() => run(async () => {
          const id = await copy.mutateAsync({ start: kstInputToIso(copyStart), copyRoster })
          navigate(`${base}/${id}`)
        }, '일정을 복사했어요.')}>
        <p className="mb-3">같은 내용의 새 일정(반복 없음)을 만들어요.</p>
        <TextInput label="새 시작 시각 (한국 시간)" type="datetime-local" value={copyStart} onChange={(e) => setCopyStart(e.target.value)} />
        <label className="mt-3 flex min-h-9 cursor-pointer items-center gap-2.5 text-ink"><input type="checkbox" className="size-4 accent-gold" checked={copyRoster} onChange={(e) => setCopyRoster(e.target.checked)} />로스터도 함께 복사</label>
      </ConfirmDialog>
    </div>
  )
}
