import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router'
import { LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { SelectInput, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useJobs } from '@/features/parties/api'
import { toUserMessage } from '@/lib/errors'
import { rememberPostLoginPath } from '@/lib/invite'
import { blankItem, clearPosition, sameDraft, toPayload } from '@/lib/roster'
import { useUnsavedGuard } from '@/lib/useUnsavedGuard'
import type { RosterDraftItem, SharedRoster } from '@/types/db'
import { JobIcon } from '@/components/common/JobIcon'
import { PARTY_TYPE_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { useSaveSharedRoster, useSharedRoster } from './api'

const KIND: Record<string, string> = { TANK: '탱커', HEALER: '힐러', DPS: '딜러' }

/** 공유 링크로 보는 로스터. 보기 링크는 로그인 없이 읽기만, 편집 링크는 로그인하면 바꿀 수 있어요. */
export function SharedRosterPage() {
  const { token = '' } = useParams()
  const roster = useSharedRoster(token)
  const { session } = useAuth()

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl flex-col gap-6 px-5 py-10">
      {roster.isLoading ? <LoadingBlock /> : roster.error || !roster.data ? (
        <div className="flex flex-col gap-2 py-16 text-center">
          <h1 className="font-display text-xl text-gold">열 수 없는 링크예요</h1>
          <p className="text-sm text-muted">기간이 지났거나 공대장이 링크를 닫았을 수 있어요.</p>
        </div>
      ) : (
        <>
          <header className="flex flex-col gap-1">
            <p className="text-xs text-muted">{roster.data.party_name} · {PARTY_TYPE_LABEL[roster.data.content_type]}</p>
            <h1 className="font-display text-2xl text-gold">{roster.data.title}</h1>
            <p className="text-sm text-muted">{formatSeoul(roster.data.start_at, 'M월 d일 HH:mm')} ~ {formatSeoul(roster.data.end_at, 'HH:mm')}
              {roster.data.cancelled && <span className="ml-2"><Badge tone="warn">취소됨</Badge></span>}</p>
          </header>
          {roster.data.editable ? (
            <SharedEditor token={token} data={roster.data} />
          ) : (
            <>
              <ReadOnlyList data={roster.data} />
              {roster.data.can_edit && !session && (
                <p className="flex flex-col gap-2 border-l-2 border-gold pl-4 text-sm text-muted">
                  이 링크는 로그인하면 편성을 바꿀 수 있어요.
                  <Link to="/login" onClick={() => rememberPostLoginPath(`/s/${token}`)} className="self-start text-gold underline underline-offset-4">로그인하고 편집하기</Link>
                </p>
              )}
              {roster.data.can_edit && session && <p className="text-sm text-muted">취소됐거나 보관된 일정이라 지금은 바꿀 수 없어요.</p>}
              <p className="text-xs text-muted">{formatSeoul(roster.data.expires_at, 'M/d HH:mm')}까지 {roster.data.can_edit ? '열려 있는 링크예요.' : '볼 수 있는 읽기 전용 링크예요.'}</p>
            </>
          )}
        </>
      )}
    </main>
  )
}

function ReadOnlyList({ data }: { data: SharedRoster }) {
  return (
    <ul className="flex flex-col">
      {data.assignments.map((a) => {
        const job = a.job && a.job_role ? { code: a.job, name_ko: a.job_name ?? a.job, role: a.job_role, icon_url: a.icon_url, sort_order: 0, is_active: true } : null
        return (
          <li key={a.position} className="flex items-center gap-3 border-t border-elevated py-3 first:border-t-0">
            <div className="w-20 shrink-0"><p className="font-display text-gold">{a.position}</p><p className="text-xs text-muted">{KIND[a.kind]}</p></div>
            <span className={a.name ? 'font-medium' : 'text-muted'}>{a.name ?? '비어 있음'}</span>
            {a.job && <span className="flex items-center gap-1.5 text-sm text-muted"><JobIcon job={job} code={a.job} />{a.job_name ?? a.job}</span>}
            {a.is_substitute && <Badge tone="warn">대타</Badge>}
          </li>
        )
      })}
    </ul>
  )
}

/** 편집 링크로 들어온 로그인 사용자의 편집기 */
function SharedEditor({ token, data }: { token: string; data: SharedRoster }) {
  const toast = useToast()
  const jobs = useJobs()
  const save = useSaveSharedRoster(token)
  const initial = useMemo<RosterDraftItem[]>(() => data.assignments.map((a) => ({
    ...blankItem(a.position), member_user_id: a.member_user_id, job_code: a.job, is_substitute: a.is_substitute, substitute_name: a.substitute_name,
  })), [data.assignments])
  const [draft, setDraft] = useState(initial)
  const dirty = !sameDraft(draft, initial)
  useUnsavedGuard(dirty)
  const taken = draft.flatMap((d) => (d.member_user_id ? [d.member_user_id] : []))
  const patch = (pos: string, change: Partial<RosterDraftItem>) => setDraft((d) => d.map((x) => (x.position_code === pos ? { ...x, ...change } : x)))

  const onSave = async () => {
    try { await save.mutateAsync(toPayload(draft)); toast.success('편성을 저장했어요.') } catch (e) { toast.error(toUserMessage(e)) }
  }

  return (
    <>
      <p className="border-l-2 border-gold pl-4 text-sm leading-relaxed text-muted">편집 링크로 열었어요. 저장하면 공대원 모두에게 바로 반영되고, 바꾼 사람으로 내 닉네임이 일정 변경 이력에 남아요.</p>
      <ul className="flex flex-col">
        {data.assignments.map((a) => {
          const item = draft.find((d) => d.position_code === a.position)!
          const external = item.substitute_name !== null
          return (
            <li key={a.position} className="flex flex-col gap-3 border-t border-elevated py-3 first:border-t-0">
              <div className="flex items-baseline gap-2"><p className="font-display text-gold">{a.position}</p><p className="text-xs text-muted">{KIND[a.kind]}</p></div>
              <div className="flex flex-wrap items-end gap-3">
                <div className="w-full sm:w-56">
                  {external ? (
                    <TextInput label="외부 대타 이름" value={item.substitute_name ?? ''} maxLength={30}
                      onChange={(e) => patch(a.position, { substitute_name: e.target.value, member_user_id: null, is_substitute: true })} />
                  ) : (
                    <SelectInput label="공대원" value={item.member_user_id ?? ''} onChange={(e) => patch(a.position, { member_user_id: e.target.value || null })}>
                      <option value="">비어 있음</option>
                      {data.members.map((m) => <option key={m.user_id} value={m.user_id} disabled={taken.includes(m.user_id) && m.user_id !== item.member_user_id}>{m.nickname}</option>)}
                    </SelectInput>
                  )}
                </div>
                <div className="w-full sm:w-40">
                  <SelectInput label="직업" value={item.job_code ?? ''} onChange={(e) => patch(a.position, { job_code: e.target.value || null })}>
                    <option value="">선택 안 함</option>
                    {(jobs.data ?? []).map((j) => <option key={j.code} value={j.code}>{j.name_ko}</option>)}
                  </SelectInput>
                </div>
                <div className="flex flex-wrap gap-2 pb-0.5">
                  <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm">
                    <input type="checkbox" className="size-4 accent-gold" checked={item.is_substitute} disabled={external} onChange={(e) => patch(a.position, { is_substitute: e.target.checked })} />대타
                  </label>
                  <Button size="sm" variant="ghost" className="min-h-11" onClick={() => patch(a.position, external ? { substitute_name: null, is_substitute: false } : { substitute_name: '', member_user_id: null, is_substitute: true })}>
                    {external ? '공대원으로 선택' : '외부 대타'}
                  </Button>
                  {(item.member_user_id || item.substitute_name || item.job_code) && <Button size="sm" variant="ghost" className="min-h-11" onClick={() => setDraft((d) => clearPosition(d, a.position))}>비우기</Button>}
                </div>
              </div>
            </li>
          )
        })}
      </ul>
      <div className="flex gap-2">
        <Button disabled={!dirty} loading={save.isPending} onClick={onSave}>저장</Button>
        <Button variant="secondary" disabled={!dirty} onClick={() => setDraft(initial)}>되돌리기</Button>
      </div>
      <p className="text-xs text-muted">{formatSeoul(data.expires_at, 'M/d HH:mm')}까지 열려 있는 편집 링크예요.</p>
    </>
  )
}
