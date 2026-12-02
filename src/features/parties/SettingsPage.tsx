import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { Checkbox, SelectInput, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { formatSeoul } from '@/lib/time'
import { FEATURE_KEYS, FEATURE_LABEL } from '@/lib/labels'
import type { FeatureKey } from '@/types/db'
import { useArchiveParty, useCancelPartyDeletion, useJobs, useRequestPartyDeletion, useUnarchiveParty, useSetPermissions, useTimeSlots, useTransferOwnership, useUpdateParty } from './api'
import { usePartyContext } from './PartyContext'
import { PartyForm } from './PartyForm'
import type { PartyFormValues } from './schemas'

export function SettingsPage() {
  const { party, members, permissions, myRole, userId } = usePartyContext()
  const jobs = useJobs()
  const slots = useTimeSlots()
  const toast = useToast()
  const navigate = useNavigate()
  const update = useUpdateParty(party.id, userId)
  const setPerms = useSetPermissions(party.id)
  const transfer = useTransferOwnership(party.id, userId)
  const archive = useArchiveParty(party.id, userId)
  const unarchive = useUnarchiveParty(party.id, userId)
  const requestDelete = useRequestPartyDeletion(party.id, userId)
  const cancelDelete = useCancelPartyDeletion(party.id, userId)
  const [typedName, setTypedName] = useState('')

  const [perms, setPermsState] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(FEATURE_KEYS.map((k) => [k, permissions[k] === true])))
  const [newOwner, setNewOwner] = useState('')
  const [confirm, setConfirm] = useState<'transfer' | 'archive' | 'delete' | null>(null)

  // 설정은 공대장만 볼 수 있어요. (서버의 RLS도 같은 규칙입니다)
  if (myRole !== 'OWNER') return <Navigate to={`/parties/${party.id}`} replace />
  if (jobs.isLoading || slots.isLoading) return <LoadingBlock />
  if (jobs.isError || slots.isError) return <ErrorNotice error={jobs.error ?? slots.error} />

  const candidates = members.filter((m) => m.user_id !== userId)
  const defaults: PartyFormValues = {
    name: party.name, intro: party.intro ?? '', type: party.type, max_members: party.max_members,
    recruit_status: party.recruit_status, is_public: party.is_public, discord_invite_url: party.discord_invite_url ?? '',
    recruiting_jobs: party.recruiting_jobs, active_slots: party.active_slots, regular_schedule_note: party.regular_schedule_note ?? '',
  }

  return (
    <div className="flex max-w-3xl flex-col gap-14">
      <section aria-labelledby="basic">
        <h2 id="basic" className="mb-5 text-lg font-bold">기본 정보</h2>
        {party.archived_at && <p className="mb-5 border border-warn px-4 py-3 text-sm">보관된 공대는 설정을 바꿀 수 없어요.</p>}
        <PartyForm defaults={defaults} jobs={jobs.data ?? []} slots={slots.data ?? []} submitLabel="저장"
          onSubmit={async (values) => {
            try { await update.mutateAsync(values); toast.success('공대 설정을 저장했어요.') }
            catch (e) { toast.error(toUserMessage(e)); return false }
          }} />
      </section>

      <section aria-labelledby="perms" className="border-t border-elevated pt-8">
        <h2 id="perms" className="text-lg font-bold">부공대장 권한</h2>
        <p className="mt-1 text-sm text-muted">부공대장이 쓸 수 있는 기능을 정해요. 공대장은 항상 모든 기능을 쓸 수 있어요.</p>
        <div className="mt-4 flex flex-col">
          {FEATURE_KEYS.map((k: FeatureKey) => (
            <Checkbox key={k} label={FEATURE_LABEL[k]} checked={perms[k] === true}
              onChange={(e) => setPermsState((p) => ({ ...p, [k]: e.target.checked }))} />
          ))}
        </div>
        <div className="mt-4">
          <Button loading={setPerms.isPending} onClick={async () => {
            try { await setPerms.mutateAsync(perms); toast.success('부공대장 권한을 저장했어요.') }
            catch (e) { toast.error(toUserMessage(e)) }
          }}>권한 저장</Button>
        </div>
      </section>

      <section aria-labelledby="transfer" className="border-t border-elevated pt-8">
        <h2 id="transfer" className="text-lg font-bold">공대장 위임</h2>
        <p className="mt-1 text-sm text-muted">위임하면 나는 부공대장이 되고, 선택한 공대원이 새 공대장이 돼요.</p>
        <div className="mt-4 flex flex-wrap items-end gap-4">
          <div className="w-64">
            <SelectInput label="새 공대장" value={newOwner} onChange={(e) => setNewOwner(e.target.value)}>
              <option value="">공대원 선택</option>
              {candidates.map((m) => <option key={m.user_id} value={m.user_id}>{m.profiles?.nickname ?? m.user_id}</option>)}
            </SelectInput>
          </div>
          <Button variant="secondary" disabled={!newOwner} onClick={() => setConfirm('transfer')}>위임하기</Button>
        </div>
        {candidates.length === 0 && <p className="mt-3 text-sm text-muted">위임할 공대원이 없어요. 먼저 공대원을 초대해 주세요.</p>}
      </section>

      <section aria-labelledby="archive" className="border-t border-elevated pt-8">
        <h2 id="archive" className="text-lg font-bold">공대 보관</h2>
        <p className="mt-1 text-sm text-muted">보관하면 설정 수정, 초대, 신규 가입이 막혀요. 기록은 삭제되지 않고, 언제든 다시 풀 수 있어요.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className={party.archived_at ? 'text-sm text-warn' : 'text-sm text-muted'}>{party.archived_at ? '지금 보관 중이에요' : '지금은 보관하지 않아요'}</span>
          {party.archived_at ? (
            <Button variant="secondary" disabled={Boolean(party.deletion_scheduled_at)} loading={unarchive.isPending}
              onClick={async () => { try { await unarchive.mutateAsync(undefined); toast.success('보관을 해제했어요.') } catch (e) { toast.error(toUserMessage(e)) } }}>보관 해제</Button>
          ) : (
            <Button variant="danger" onClick={() => setConfirm('archive')}>공대 보관</Button>
          )}
        </div>
      </section>

      <section aria-labelledby="delete" className="border-t border-elevated pt-8">
        <h2 id="delete" className="text-lg font-bold">공대 삭제</h2>
        {party.deletion_scheduled_at ? (
          <>
            <p className="mt-1 text-sm leading-relaxed text-warn">{formatSeoul(party.deletion_scheduled_at, 'M월 d일 HH:mm')}에 삭제될 예정이에요. 그때까지는 읽기 전용이고, 취소하면 원래대로 돌아와요.</p>
            <div className="mt-4"><Button variant="secondary" loading={cancelDelete.isPending}
              onClick={async () => { try { await cancelDelete.mutateAsync(undefined); toast.success('삭제를 취소했어요.') } catch (e) { toast.error(toUserMessage(e)) } }}>삭제 취소</Button></div>
          </>
        ) : (
          <>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-muted">삭제를 요청하면 3일 동안 공대가 읽기 전용으로 바뀌고 공대원에게 알림이 가요. 그 안에 취소할 수 있고, 3일이 지나면 일정·로스터·레이드·공지 등 모든 기록이 영구 삭제돼요.</p>
            <div className="mt-4"><Button variant="danger" onClick={() => { setTypedName(''); setConfirm('delete') }}>공대 삭제 예약</Button></div>
          </>
        )}
      </section>

      <ConfirmDialog open={confirm === 'delete'} danger title="공대 삭제를 예약할까요?" confirmLabel="삭제 예약" loading={requestDelete.isPending}
        confirmDisabled={typedName.trim() !== party.name}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          try { await requestDelete.mutateAsync(typedName); toast.success('3일 뒤 삭제로 예약했어요.'); setConfirm(null) }
          catch (e) { toast.error(toUserMessage(e)) }
        }}>
        <p className="mb-3">3일 뒤 모든 기록이 영구 삭제돼요. 확인을 위해 공대 이름 <b className="text-ink">{party.name}</b> 을(를) 입력해 주세요.</p>
        <TextInput label="공대 이름" value={typedName} onChange={(e) => setTypedName(e.target.value)} autoComplete="off" />
      </ConfirmDialog>

      <ConfirmDialog open={confirm === 'transfer'} title="공대장을 위임할까요?" confirmLabel="위임" loading={transfer.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          try {
            await transfer.mutateAsync(newOwner)
            toast.success('공대장을 위임했어요.')
            navigate(`/parties/${party.id}`, { replace: true })
          } catch (e) { toast.error(toUserMessage(e)) }
          setConfirm(null)
        }}>
        <b className="text-ink">{candidates.find((m) => m.user_id === newOwner)?.profiles?.nickname}</b> 님에게 공대장을 넘기고, 나는 부공대장이 돼요. 되돌리려면 새 공대장의 동의가 필요해요.
      </ConfirmDialog>

      <ConfirmDialog open={confirm === 'archive'} danger title="공대를 보관할까요?" confirmLabel="보관" loading={archive.isPending}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          try {
            await archive.mutateAsync(undefined)
            toast.success('공대를 보관했어요.')
            navigate('/parties', { replace: true })
          } catch (e) { toast.error(toUserMessage(e)) }
          setConfirm(null)
        }}>
        <b className="text-ink">{party.name}</b> 이(가) 보관돼요. 이후에는 설정 수정과 신규 가입이 불가능해요.
      </ConfirmDialog>
    </div>
  )
}
