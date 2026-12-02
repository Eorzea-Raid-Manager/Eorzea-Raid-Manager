import { useState, type FormEvent } from 'react'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Checkbox, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { usePartyContext } from '@/features/parties/PartyContext'
import { toUserMessage } from '@/lib/errors'
import { can } from '@/lib/permissions'
import { formatSeoul } from '@/lib/time'
import type { DeliveryRow } from '@/types/db'
import { useDeleteDiscord, useDeliveries, useDiscordStatus, useRetryDelivery, useSaveDiscord } from './api'

const WEBHOOK_RE = /^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/
const STATUS_LABEL = { PENDING: '대기', SENT: '전송됨', FAILED: '실패' } as const
const STATUS_TONE = { PENDING: 'muted', SENT: 'ok', FAILED: 'danger' } as const

export function DiscordPage() {
  const { party, myRole, permissions } = usePartyContext()
  const allowed = can(myRole, permissions, 'DISCORD_NOTIFY')
  if (!allowed) return <EmptyState title="권한이 없어요" description="디스코드 연동은 공대장이나 권한을 받은 부공대장만 볼 수 있어요." />
  return (
    <div className="flex flex-col gap-8">
      <Settings partyId={party.id} />
      <History partyId={party.id} />
    </div>
  )
}

function Settings({ partyId }: { partyId: string }) {
  const status = useDiscordStatus(partyId)
  const save = useSaveDiscord(partyId)
  const del = useDeleteDiscord(partyId)
  const toast = useToast()
  const [webhook, setWebhook] = useState('')
  const [enabled, setEnabled] = useState<boolean | null>(null)
  const [err, setErr] = useState<string | null>(null)
  const [confirm, setConfirm] = useState(false)

  if (status.isLoading) return <LoadingBlock />
  if (status.error) return <ErrorNotice error={status.error} onRetry={() => status.refetch()} />
  const s = status.data!
  const on = enabled ?? (s.configured ? s.enabled : true)

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    const url = webhook.trim()
    if (!s.configured && !url) return setErr('웹훅 주소를 입력해 주세요.')
    if (url && !WEBHOOK_RE.test(url)) return setErr('디스코드 웹훅 주소 형식이 아니에요. https://discord.com/api/webhooks/… 로 시작해야 해요.')
    setErr(null)
    try { await save.mutateAsync({ webhook: url, enabled: on }); setWebhook(''); setEnabled(null); toast.success('저장했어요.') }
    catch (e2) { toast.error(toUserMessage(e2)) }
  }

  return (
    <section aria-labelledby="dc-title" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 id="dc-title" className="text-lg font-bold">디스코드 알림</h2>
        {s.configured ? <Badge tone={s.enabled ? 'ok' : 'muted'}>{s.enabled ? '켜짐' : '꺼짐'}</Badge> : <Badge>연결 안 됨</Badge>}
      </div>
      <p className="max-w-2xl text-sm leading-relaxed text-muted">
        새 일정, 일정 취소, 공지, 클리어 소식과 참석 리마인더(시작 24시간 전 미응답자, 1시간 전 안내)를 디스코드 채널로 보내요.
        디스코드에서 채널 설정 → 연동 → 웹후크를 만들고 주소를 붙여 넣어 주세요. 주소는 저장 후 다시 볼 수 없어요.
      </p>
      <form onSubmit={submit} noValidate className="flex max-w-xl flex-col gap-4">
        <TextInput label={s.configured ? `웹훅 주소 (현재 ${s.hint}) — 바꿀 때만 입력` : '웹훅 주소'} type="password" autoComplete="off"
          value={webhook} onChange={(e) => setWebhook(e.target.value)} placeholder="https://discord.com/api/webhooks/…" error={err ?? undefined} />
        <Checkbox label="알림 보내기" checked={on} onChange={(e) => setEnabled(e.target.checked)} />
        <div className="flex gap-2">
          <Button type="submit" loading={save.isPending}>저장</Button>
          {s.configured && <Button variant="danger" onClick={() => setConfirm(true)}>연동 해제</Button>}
        </div>
      </form>
      <ConfirmDialog open={confirm} danger title="디스코드 연동을 해제할까요?" confirmLabel="해제" loading={del.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => { try { await del.mutateAsync(); setConfirm(false); toast.success('연동을 해제했어요.') } catch (e) { toast.error(toUserMessage(e)) } }}>
        저장된 웹훅 주소가 삭제돼요. 다시 쓰려면 주소를 새로 입력해야 해요.
      </ConfirmDialog>
    </section>
  )
}

function History({ partyId }: { partyId: string }) {
  const q = useDeliveries(partyId)
  const retry = useRetryDelivery(partyId)
  const toast = useToast()
  const rows = q.data ?? []
  return (
    <section aria-labelledby="dc-history" className="flex flex-col gap-3">
      <h2 id="dc-history" className="text-lg font-bold">전송 내역</h2>
      {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> : rows.length === 0 ? (
        <p className="text-sm text-muted">아직 보낸 알림이 없어요.</p>
      ) : (
        <ul className="divide-y divide-elevated border-y border-elevated">
          {rows.map((r: DeliveryRow) => (
            <li key={r.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 py-3 text-sm">
              <Badge tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status]}</Badge>
              <span className="min-w-0 flex-1 basis-60 whitespace-pre-line break-words">{r.content}</span>
              <span className="shrink-0 text-xs text-muted">{formatSeoul(r.created_at, 'M/d HH:mm')}</span>
              {r.status !== 'SENT' && r.last_error && <p className="basis-full text-xs text-danger">실패 {r.attempts}회: {r.last_error}</p>}
              {r.status === 'FAILED' && (
                <Button size="sm" variant="secondary" loading={retry.isPending}
                  onClick={() => retry.mutate(r.id, { onError: (e) => toast.error(toUserMessage(e)) })}>다시 보내기</Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
