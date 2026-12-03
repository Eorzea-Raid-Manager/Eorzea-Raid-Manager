import { useState, type ReactNode } from 'react'
import { useNavigate } from 'react-router'
import { JobIcon } from '@/components/common/JobIcon'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SelectInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { PARTY_TYPE_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { useJobs, useLeaveParty, useTimeSlots, useUpdateMyJobs } from './api'
import { usePartyContext } from './PartyContext'

export function OverviewPage() {
  const { party, members, myRole, userId } = usePartyContext()
  const jobs = useJobs()
  const slots = useTimeSlots()
  const toast = useToast()
  const navigate = useNavigate()
  const leave = useLeaveParty(party.id, userId)
  const updateJobs = useUpdateMyJobs(party.id, userId)
  const [confirmLeave, setConfirmLeave] = useState(false)

  const me = members.find((m) => m.user_id === userId)
  const jobName = (code: string) => jobs.data?.find((j) => j.code === code)?.name_ko ?? code
  const slotName = (code: string) => slots.data?.find((s) => s.code === code)?.label_ko ?? code

  const rows: Array<[string, ReactNode]> = [
    ['공대 유형', PARTY_TYPE_LABEL[party.type]],
    ['인원', `${members.length} / ${party.max_members}명`],
    ['모집', party.archived_at ? '보관됨' : party.recruit_status === 'OPEN' ? '모집 중' : '모집 마감'],
    ['공개 여부', party.is_public ? '공개 공대' : '비공개'],
    ['정기 일정', party.regular_schedule_note ?? '미정'],
    ['활동 시간대', party.active_slots.length ? party.active_slots.map(slotName).join(', ') : '미정'],
    ['모집 직업', party.recruiting_jobs.length
      ? <span className="flex flex-wrap gap-x-4 gap-y-1">{party.recruiting_jobs.map((c) => (
          <span key={c} className="inline-flex items-center gap-1.5"><JobIcon job={jobs.data?.find((j) => j.code === c)} code={c} size={16} />{jobName(c)}</span>
        ))}</span>
      : '제한 없음'],
    ['생성일', formatSeoul(party.created_at, 'yyyy-MM-dd')],
  ]

  return (
    <div className="flex flex-col gap-10">
      {party.intro && <p className="max-w-3xl whitespace-pre-line leading-relaxed">{party.intro}</p>}

      <dl className="grid max-w-3xl gap-x-8 sm:grid-cols-[9rem_1fr]">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="border-t border-elevated py-3 text-sm text-muted">{k}</dt>
            <dd className="border-t border-elevated py-3 text-sm">{v}</dd>
          </div>
        ))}
        {party.discord_invite_url && (
          <div className="contents">
            <dt className="border-t border-elevated py-3 text-sm text-muted">디스코드</dt>
            <dd className="border-t border-elevated py-3 text-sm">
              <a href={party.discord_invite_url} target="_blank" rel="noopener noreferrer">서버 초대 링크 열기</a>
            </dd>
          </div>
        )}
      </dl>

      {me && (
        <section aria-labelledby="my-jobs" className="max-w-3xl">
          <h2 id="my-jobs" className="text-lg font-bold">내 직업</h2>
          <p className="mt-1 text-sm text-muted">이 공대에서 주로 쓰는 직업이에요. 실제 레이드 참가 직업은 로스터에서 따로 정해요.</p>
          <form className="mt-4 flex flex-wrap items-end gap-4" onSubmit={async (e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            try {
              await updateJobs.mutateAsync({ main_job: String(data.get('main') || '') || null, sub_job: String(data.get('sub') || '') || null })
              toast.success('내 직업을 저장했어요.')
            } catch (err) { toast.error(toUserMessage(err)) }
          }}>
            <div className="min-w-40 flex-1">
              <SelectInput label="주 직업" name="main" defaultValue={me.main_job ?? ''}>
                <option value="">선택 안 함</option>
                {jobs.data?.map((j) => <option key={j.code} value={j.code}>{j.name_ko}</option>)}
              </SelectInput>
            </div>
            <div className="min-w-40 flex-1">
              <SelectInput label="부 직업" name="sub" defaultValue={me.sub_job ?? ''}>
                <option value="">선택 안 함</option>
                {jobs.data?.map((j) => <option key={j.code} value={j.code}>{j.name_ko}</option>)}
              </SelectInput>
            </div>
            <Button type="submit" variant="secondary" loading={updateJobs.isPending}>저장</Button>
          </form>
        </section>
      )}

      {myRole !== 'OWNER' && (
        <section className="max-w-3xl border-t border-elevated pt-6">
          <h2 className="text-lg font-bold">공대 탈퇴</h2>
          <p className="mt-1 text-sm text-muted">탈퇴하면 이 공대의 일정과 정보를 볼 수 없어요. 다시 가입하려면 새 초대 링크가 필요해요.</p>
          <div className="mt-4"><Button variant="danger" onClick={() => setConfirmLeave(true)}>공대 탈퇴</Button></div>
          <ConfirmDialog open={confirmLeave} danger title="정말 탈퇴할까요?" confirmLabel="탈퇴" loading={leave.isPending}
            onCancel={() => setConfirmLeave(false)}
            onConfirm={async () => {
              try {
                await leave.mutateAsync(undefined)
                toast.success('공대에서 탈퇴했어요.')
                navigate('/parties', { replace: true })
              } catch (e) { toast.error(toUserMessage(e)); setConfirmLeave(false) }
            }}>
            <b className="text-ink">{party.name}</b> 에서 탈퇴합니다.
          </ConfirmDialog>
        </section>
      )}
    </div>
  )
}
