import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button } from '@/components/ui/Button'
import { SelectInput, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { can } from '@/lib/permissions'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'
import type { PartyReserve } from '@/types/db'
import { useJobs } from './api'
import { usePartyContext } from './PartyContext'

const key = (partyId: string) => ['party', partyId, 'reserves'] as const

function useReserves(partyId: string) {
  return useQuery({
    queryKey: key(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('party_reserves').select('*').eq('party_id', partyId).order('created_at').returns<PartyReserve[]>()
      if (error) throw error
      return data
    },
  })
}

type Draft = { id: string | null; user: string; name: string; jobs: string[]; note: string }
const blank: Draft = { id: null, user: '', name: '', jobs: [], note: '' }

/** 불참이 나왔을 때 바로 부를 사람을 미리 적어 두는 명단. 공대원이 아닌 지인도 이름으로 등록할 수 있어요. */
export function ReservesPanel() {
  const { party, members, myRole, permissions } = usePartyContext()
  const q = useReserves(party.id)
  const jobs = useJobs()
  const qc = useQueryClient()
  const toast = useToast()
  const manage = can(myRole, permissions, 'ROSTER_EDIT') && !party.archived_at
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const save = useMutation({
    mutationFn: async (d: Draft) => {
      const { error: e } = await supabase.rpc('save_reserve', {
        p_party: party.id, p_id: d.id, p_user: d.user || null, p_name: d.user ? null : d.name, p_jobs: d.jobs, p_note: d.note,
      })
      if (e) throw e
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key(party.id) }),
  })
  const remove = useMutation({
    mutationFn: async (id: string) => { const { error: e } = await supabase.rpc('delete_reserve', { p_reserve: id }); if (e) throw e },
    onSuccess: () => qc.invalidateQueries({ queryKey: key(party.id) }),
  })

  const nick = (id: string | null) => members.find((m) => m.user_id === id)?.profiles?.nickname ?? '알 수 없음'
  const jobName = (c: string) => jobs.data?.find((j) => j.code === c)?.name_ko ?? c

  const submit = async () => {
    if (!draft) return
    if (!draft.user && !draft.name.trim()) return setError('공대원을 고르거나 이름을 입력해 주세요.')
    setError(null)
    try {
      await save.mutateAsync(draft)
      toast.success('예비 인원을 저장했어요.')
      setDraft(null)
    } catch (e) { setError(toUserMessage(e)) }
  }
  const toggleJob = (code: string) => setDraft((d) => d && ({ ...d, jobs: d.jobs.includes(code) ? d.jobs.filter((c) => c !== code) : d.jobs.length < 6 ? [...d.jobs, code] : d.jobs }))

  return (
    <section aria-labelledby="reserve-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="reserve-title" className="text-lg font-bold">예비 인원</h2>
          <p className="mt-1 text-sm text-muted">불참이 나왔을 때 부를 사람들이에요. 로스터의 대타 지정에 참고하세요.</p>
        </div>
        {manage && !draft && <Button variant="secondary" onClick={() => setDraft({ ...blank })}>예비 인원 추가</Button>}
      </div>

      {draft && (
        <div className="flex max-w-xl flex-col gap-4 border border-elevated bg-surface p-5">
          <SelectInput label="공대원" value={draft.user} onChange={(e) => setDraft({ ...draft, user: e.target.value })} hint="공대원이 아니면 비워 두고 아래에 이름을 적어요.">
            <option value="">공대원이 아님(이름 직접 입력)</option>
            {members.map((m) => <option key={m.user_id} value={m.user_id}>{m.profiles?.nickname}</option>)}
          </SelectInput>
          {!draft.user && <TextInput label="이름" maxLength={30} value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
          <fieldset>
            <legend className="text-sm font-medium">가능한 직업 <span className="font-normal text-muted">(최대 6개)</span></legend>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {jobs.data?.map((j) => (
                <button key={j.code} type="button" aria-pressed={draft.jobs.includes(j.code)} onClick={() => toggleJob(j.code)}
                  className={cn('min-h-9 cursor-pointer rounded-md border px-2.5 text-sm', draft.jobs.includes(j.code) ? 'border-gold bg-elevated text-gold' : 'border-elevated text-muted hover:text-ink')}>
                  {j.name_ko}
                </button>
              ))}
            </div>
          </fieldset>
          <TextInput label="메모(선택)" maxLength={100} placeholder="예: 목요일만 가능" value={draft.note} onChange={(e) => setDraft({ ...draft, note: e.target.value })} />
          {error && <p role="alert" className="text-sm text-danger">{error}</p>}
          <div className="flex gap-2"><Button onClick={submit} loading={save.isPending}>저장</Button><Button variant="ghost" onClick={() => { setDraft(null); setError(null) }}>취소</Button></div>
        </div>
      )}

      {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> :
        q.data!.length === 0 ? <EmptyState title="등록된 예비 인원이 없어요" description={manage ? '자주 대신 들어와 줄 사람을 적어 두면 급할 때 편해요.' : undefined} /> : (
          <ul className="divide-y divide-elevated border-y border-elevated">
            {q.data!.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3">
                <div className="min-w-40 flex-1">
                  <p className="font-medium">{r.user_id ? nick(r.user_id) : r.display_name}{!r.user_id && <span className="ml-2 text-xs text-muted">외부</span>}</p>
                  <p className="text-sm text-muted">{[r.job_codes.map(jobName).join(', '), r.note].filter(Boolean).join(' · ') || '직업 미등록'}</p>
                </div>
                {manage && <>
                  <Button variant="ghost" size="sm" onClick={() => setDraft({ id: r.id, user: r.user_id ?? '', name: r.display_name ?? '', jobs: r.job_codes, note: r.note ?? '' })}>수정</Button>
                  <Button variant="ghost" size="sm" className="text-danger hover:text-danger" loading={remove.isPending && remove.variables === r.id}
                    onClick={async () => { try { await remove.mutateAsync(r.id) } catch (e) { toast.error(toUserMessage(e)) } }}>삭제</Button>
                </>}
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
