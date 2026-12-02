import { useState } from 'react'
import { Link } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button, buttonClass } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Checkbox, TextArea } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { useJobs, useTimeSlots } from '@/features/parties/api'
import { ReportDialog } from '@/features/reports/ReportDialog'
import { toUserMessage } from '@/lib/errors'
import { JOB_ROLES, JOB_ROLE_LABEL, PARTY_TYPE_LABEL } from '@/lib/labels'
import type { PublicParty } from '@/types/db'
import { useRequestJoinPublic, useSearchParties } from './api'

const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v])

export function DiscoverPage() {
  const jobs = useJobs()
  const slots = useTimeSlots()
  const [selJobs, setSelJobs] = useState<string[]>([])
  const [selSlots, setSelSlots] = useState<string[]>([])
  const [openOnly, setOpenOnly] = useState(true)
  const result = useSearchParties({ jobs: selJobs, slots: selSlots, openOnly })
  const [applyTo, setApplyTo] = useState<PublicParty | null>(null)
  const [reportTo, setReportTo] = useState<PublicParty | null>(null)

  const jobName = (c: string) => jobs.data?.find((j) => j.code === c)?.name_ko ?? c
  const slotName = (c: string) => slots.data?.find((s) => s.code === c)?.label_ko ?? c

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="공대 찾기" description="공개된 공대를 모집 직업과 활동 시간대로 찾아요. 가입은 공대장이 승인해야 완료돼요." />

      <section aria-label="검색 조건" className="flex flex-col gap-4 border-b border-elevated pb-5">
        <fieldset>
          <legend className="mb-1 text-sm font-medium">활동 시간대 <span className="text-xs text-muted">(KST)</span></legend>
          <div className="flex flex-wrap gap-x-5">
            {slots.data?.map((s) => <Checkbox key={s.code} label={s.label_ko} checked={selSlots.includes(s.code)} onChange={() => setSelSlots(toggle(selSlots, s.code))} />)}
          </div>
        </fieldset>
        <fieldset>
          <legend className="mb-1 text-sm font-medium">모집 직업</legend>
          <div className="flex flex-col gap-1">
            {JOB_ROLES.map((role) => (
              <div key={role} className="flex flex-wrap items-center gap-x-4">
                <span className="w-full text-xs text-muted sm:w-32">{JOB_ROLE_LABEL[role]}</span>
                {jobs.data?.filter((j) => j.role === role).map((j) => (
                  <Checkbox key={j.code} label={j.name_ko} checked={selJobs.includes(j.code)} onChange={() => setSelJobs(toggle(selJobs, j.code))} />
                ))}
              </div>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-wrap items-center gap-4">
          <Checkbox label="모집 중인 공대만" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
          {(selJobs.length > 0 || selSlots.length > 0) && (
            <button type="button" className="min-h-9 cursor-pointer text-sm text-muted underline" onClick={() => { setSelJobs([]); setSelSlots([]) }}>조건 지우기</button>
          )}
        </div>
      </section>

      {result.isLoading ? <LoadingBlock /> : result.error ? <ErrorNotice error={result.error} onRetry={() => result.refetch()} /> : result.data?.length === 0 ? (
        <EmptyState title="조건에 맞는 공대가 없어요" description="조건을 줄이거나 '모집 중인 공대만'을 꺼 보세요." />
      ) : (
        <ul className="divide-y divide-elevated border-y border-elevated">
          {result.data?.map((p) => (
            <li key={p.id} className="flex flex-col gap-2 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-bold">{p.name}</h2>
                <Badge tone={p.recruit_status === 'OPEN' ? 'ok' : 'muted'}>{p.recruit_status === 'OPEN' ? '모집 중' : '모집 마감'}</Badge>
                <span className="text-xs text-muted">{PARTY_TYPE_LABEL[p.type]} · {p.member_count}/{p.max_members}명</span>
              </div>
              {p.intro && <p className="whitespace-pre-line text-sm leading-relaxed">{p.intro}</p>}
              <p className="text-sm text-muted">
                {p.active_slots.length ? p.active_slots.map(slotName).join(', ') : '활동 시간 미정'}
                {p.regular_schedule_note && ` · ${p.regular_schedule_note}`}
              </p>
              {p.recruiting_jobs.length > 0 && <p className="text-sm text-muted">모집: {p.recruiting_jobs.map(jobName).join(', ')}</p>}
              <div className="flex gap-2">
                {p.is_member ? <Link to={`/parties/${p.id}`} className={buttonClass('secondary', 'sm')}>내 공대로 이동</Link>
                  : p.has_pending ? <Button size="sm" variant="secondary" disabled>승인 대기 중</Button>
                  : <Button size="sm" disabled={p.recruit_status !== 'OPEN' || p.member_count >= p.max_members} onClick={() => setApplyTo(p)}>
                      {p.member_count >= p.max_members ? '정원 가득' : '가입 신청'}
                    </Button>}
                {!p.is_member && <Button size="sm" variant="ghost" onClick={() => setReportTo(p)}>신고</Button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      {applyTo && <Apply party={applyTo} onClose={() => setApplyTo(null)} />}
      {reportTo && <ReportDialog open type="PARTY" target={reportTo.id} label={reportTo.name} onClose={() => setReportTo(null)} />}
    </div>
  )
}

function Apply({ party, onClose }: { party: PublicParty; onClose: () => void }) {
  const apply = useRequestJoinPublic()
  const toast = useToast()
  const [message, setMessage] = useState('')
  const send = async () => {
    try { await apply.mutateAsync({ party: party.id, message }); toast.success('가입 신청을 보냈어요. 승인되면 알려 드릴게요.'); onClose() }
    catch (e) { toast.error(toUserMessage(e)) }
  }
  return (
    <ConfirmDialog open title={`${party.name}에 가입 신청`} confirmLabel="신청" loading={apply.isPending} onConfirm={send} onCancel={onClose}>
      <TextArea label="한마디 (선택)" rows={3} maxLength={200} placeholder="주 직업, 가능한 시간 등" value={message} onChange={(e) => setMessage(e.target.value)} />
    </ConfirmDialog>
  )
}
