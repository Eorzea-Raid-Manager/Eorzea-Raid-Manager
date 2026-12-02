import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button, buttonClass } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { usePartyContext } from '@/features/parties/PartyContext'
import { toUserMessage } from '@/lib/errors'
import { PARTY_TYPE_LABEL } from '@/lib/labels'
import { can } from '@/lib/permissions'
import { cn } from '@/lib/utils'
import type { PollAnswer } from '@/types/db'
import { useClosePoll, useConfirmPoll, useDeletePoll, usePoll, useSubmitVotes } from './api'
import { bestOption, optionLabel, tallyOption } from './label'

const ANSWERS: [PollAnswer, string, string][] = [
  ['YES', '가능', 'border-ok text-ok'], ['MAYBE', '애매', 'border-warn text-warn'], ['NO', '불가', 'border-danger text-danger'],
]

export function PollDetailPage() {
  const { pollId = '' } = useParams()
  const { party, members, myRole, permissions, userId } = usePartyContext()
  const q = usePoll(pollId)
  const toast = useToast()
  const navigate = useNavigate()
  const submit = useSubmitVotes(party.id, pollId)
  const close = useClosePoll(party.id, pollId)
  const del = useDeletePoll(party.id, pollId)
  const confirm = useConfirmPoll(party.id, pollId)
  const [mine, setMine] = useState<Record<string, PollAnswer>>({})
  const [dirty, setDirty] = useState(false)
  const [ask, setAsk] = useState<null | { kind: 'close' | 'delete' } | { kind: 'confirm'; option: string }>(null)
  const [error, setError] = useState<string | null>(null)

  const data = q.data
  // 서버에 저장된 내 응답으로 시작하고, 바꾸는 동안에는 덮어쓰지 않습니다.
  useEffect(() => {
    if (!data || dirty) return
    setMine(Object.fromEntries(data.votes.filter((v) => v.user_id === userId).map((v) => [v.option_id, v.answer])))
  }, [data, dirty, userId])

  const names = useMemo(() => new Map(members.map((m) => [m.user_id, m.profiles?.nickname ?? '알 수 없음'])), [members])
  const back = <Link to={`/parties/${party.id}/polls`} className={buttonClass('ghost', 'sm', '-ml-3 self-start')}>← 투표 목록</Link>

  if (q.isLoading) return <LoadingBlock />
  if (q.error) return <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
  if (!data || data.poll.party_id !== party.id) return <div className="flex flex-col gap-4">{back}<EmptyState title="투표를 찾을 수 없어요" description="삭제됐거나 없는 투표예요." /></div>

  const { poll, options, votes } = data
  const open = poll.status === 'OPEN'
  const manage = can(myRole, permissions, 'SCHEDULE_EDIT') && !party.archived_at
  const best = bestOption(options, votes)
  const responded = new Set(votes.map((v) => v.user_id)).size

  const act = async (fn: () => Promise<unknown>, ok: string) => {
    setError(null)
    try { await fn(); toast.success(ok); setAsk(null) } catch (e) { setError(toUserMessage(e)); setAsk(null) }
  }
  const save = () => act(async () => { await submit.mutateAsync(mine); setDirty(false) }, '응답을 저장했어요.')

  return (
    <div className="flex flex-col gap-6">
      {back}
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-xl font-bold">{poll.title}</h2>
          <Badge tone={open ? 'ok' : poll.status === 'CONFIRMED' ? 'gold' : 'muted'}>{open ? '투표 중' : poll.status === 'CONFIRMED' ? '확정' : '마감'}</Badge>
        </div>
        {poll.note && <p className="whitespace-pre-wrap break-words text-sm text-muted">{poll.note}</p>}
        <p className="text-xs text-muted tabular-nums">응답 {responded}/{members.length}명 · 시간은 서울 기준</p>
      </header>

      {poll.status === 'CONFIRMED' && poll.schedule_id && (
        <p className="text-sm">일정으로 확정됐어요. <Link to={`/parties/${party.id}/schedules/${poll.schedule_id}`}>일정 보기</Link></p>
      )}

      <ul className="divide-y divide-elevated border-y border-elevated">
        {options.map((o) => {
          const t = tallyOption(o.id, votes)
          const isBest = best === o.id && poll.status !== 'CONFIRMED'
          const chosen = poll.confirmed_option === o.id
          return (
            <li key={o.id} className="flex flex-col gap-3 py-4">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="font-medium tabular-nums">{optionLabel(o.start_at, o.end_at)}</span>
                {isBest && <Badge tone="gold">가장 많이 맞아요</Badge>}
                {chosen && <Badge tone="gold">확정된 시간</Badge>}
                <span className="text-sm tabular-nums text-muted">
                  <span className="text-ok">가능 {t.yes.length}</span> · <span className="text-warn">애매 {t.maybe.length}</span> · <span className="text-danger">불가 {t.no.length}</span>
                </span>
              </div>

              {open && (
                <div role="radiogroup" aria-label={`${optionLabel(o.start_at, o.end_at)} 내 응답`} className="flex gap-2">
                  {ANSWERS.map(([value, label, tone]) => (
                    <button key={value} type="button" role="radio" aria-checked={mine[o.id] === value}
                      onClick={() => { setMine((m) => ({ ...m, [o.id]: value })); setDirty(true) }}
                      className={cn('min-h-10 flex-1 cursor-pointer rounded-md border px-3 text-sm transition-colors sm:flex-none sm:px-5',
                        mine[o.id] === value ? cn(tone, 'bg-elevated font-bold') : 'border-elevated text-muted hover:text-ink')}>
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {(t.yes.length > 0 || t.maybe.length > 0) && (
                <p className="text-xs leading-relaxed text-muted">
                  {t.yes.length > 0 && <>가능: {t.yes.map((u) => names.get(u) ?? '알 수 없음').join(', ')}</>}
                  {t.maybe.length > 0 && <>{t.yes.length > 0 && ' · '}애매: {t.maybe.map((u) => names.get(u) ?? '알 수 없음').join(', ')}</>}
                </p>
              )}

              {manage && poll.status !== 'CONFIRMED' && (
                <div><Button variant="secondary" size="sm" onClick={() => setAsk({ kind: 'confirm', option: o.id })}>이 시간으로 확정</Button></div>
              )}
            </li>
          )
        })}
      </ul>

      {error && <p role="alert" className="text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap gap-2">
        {open && <Button onClick={save} loading={submit.isPending} disabled={!dirty}>{dirty ? '응답 저장' : '저장됨'}</Button>}
        {manage && open && <Button variant="secondary" onClick={() => setAsk({ kind: 'close' })}>투표 마감</Button>}
        {manage && <Button variant="danger" onClick={() => setAsk({ kind: 'delete' })}>삭제</Button>}
      </div>

      <ConfirmDialog open={ask?.kind === 'close'} title="투표를 마감할까요?" confirmLabel="마감" loading={close.isPending}
        onConfirm={() => act(() => close.mutateAsync(), '투표를 마감했어요.')} onCancel={() => setAsk(null)}>
        마감하면 공대원이 더 이상 응답할 수 없어요. 확정은 마감 뒤에도 할 수 있어요.
      </ConfirmDialog>
      <ConfirmDialog open={ask?.kind === 'delete'} danger title="투표를 삭제할까요?" confirmLabel="삭제" loading={del.isPending}
        onConfirm={() => act(async () => { await del.mutateAsync(); navigate(`/parties/${party.id}/polls`) }, '투표를 삭제했어요.')} onCancel={() => setAsk(null)}>
        후보와 모든 응답이 지워지고 되돌릴 수 없어요. 이미 확정해 만든 일정은 그대로 남아요.
      </ConfirmDialog>
      <ConfirmDialog open={ask?.kind === 'confirm'} danger={false} title="이 시간으로 일정을 만들까요?" confirmLabel="일정 만들기" loading={confirm.isPending}
        onConfirm={() => ask?.kind === 'confirm' && act(() => confirm.mutateAsync({ option: ask.option, type: party.type }), '일정을 만들었어요. 공대원에게 알림이 가요.')}
        onCancel={() => setAsk(null)}>
        {ask?.kind === 'confirm' && (() => { const o = options.find((x) => x.id === ask.option); return o ? <p><span className="text-ink">{optionLabel(o.start_at, o.end_at)}</span> 에 “{poll.title}” 일정을 만들고, 콘텐츠 유형은 {PARTY_TYPE_LABEL[party.type]}로 해요. 유형이나 설명은 일정에서 고칠 수 있어요.</p> : null })()}
      </ConfirmDialog>
    </div>
  )
}
