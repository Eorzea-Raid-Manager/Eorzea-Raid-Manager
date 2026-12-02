import { useState } from 'react'
import { Avatar } from '@/components/common/Avatar'
import { JobIcon } from '@/components/common/JobIcon'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { SelectInput, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { ReportDialog } from '@/features/reports/ReportDialog'
import { toUserMessage } from '@/lib/errors'
import { inviteUrl } from '@/lib/invite'
import { ROLE_LABEL } from '@/lib/labels'
import { can } from '@/lib/permissions'
import { formatSeoul } from '@/lib/time'
import type { PartyInvite, PartyMember, PartyRole } from '@/types/db'
import {
  useCreateInvite, useDecideRequest, useInvites, useJobs, useJoinRequests, useRemoveMember, useRevokeInvite, useSetMemberRole,
} from './api'
import { ReservesPanel } from './ReservesPanel'
import { usePartyContext } from './PartyContext'

export function MembersPage() {
  const { party, members, permissions, myRole, userId } = usePartyContext()
  const jobs = useJobs()
  const toast = useToast()
  const canManage = can(myRole, permissions, 'MEMBER_MANAGE')
  const remove = useRemoveMember(party.id)
  const setRole = useSetMemberRole(party.id)
  const [target, setTarget] = useState<PartyMember | null>(null)
  const [reporting, setReporting] = useState<PartyMember | null>(null)

  const jobName = (code: string | null) => (code ? jobs.data?.find((j) => j.code === code)?.name_ko ?? code : null)
  // 공대장은 누구든(본인 제외), 부공대장은 일반 공대원만 추방할 수 있어요. (서버도 같은 규칙으로 검사합니다)
  const canRemove = (m: PartyMember) =>
    canManage && m.user_id !== userId && m.role !== 'OWNER' && (m.role !== 'SUB_LEADER' || myRole === 'OWNER')

  return (
    <div className="flex flex-col gap-12">
      <section aria-labelledby="members-title">
        <h2 id="members-title" className="text-lg font-bold">공대원 {members.length}명</h2>
        <ul className="mt-4 divide-y divide-elevated border-y border-elevated">
          {members.map((m) => {
            const nickname = m.profiles?.nickname ?? '알 수 없음'
            const main = jobName(m.main_job)
            const sub = jobName(m.sub_job)
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <Avatar name={nickname} path={m.profiles?.avatar_path} />
                <div className="min-w-40 flex-1">
                  <p className="font-medium">{nickname}{m.user_id === userId && <span className="ml-2 text-xs text-muted">나</span>}</p>
                  <p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-sm text-muted">
                    {m.profiles?.character_name && <span>{m.profiles.character_name}</span>}
                    {main && <><JobIcon job={jobs.data?.find((j) => j.code === m.main_job)} code={m.main_job} size={18} /><span>주 {main}</span></>}
                    {sub && <><JobIcon job={jobs.data?.find((j) => j.code === m.sub_job)} code={m.sub_job} size={18} /><span>부 {sub}</span></>}
                    {!m.profiles?.character_name && !main && !sub && '직업 미등록'}
                  </p>
                </div>
                <span className="text-sm text-muted">{formatSeoul(m.joined_at, 'yyyy-MM-dd')} 가입</span>
                {myRole === 'OWNER' && m.role !== 'OWNER' ? (
                  <div className="w-32">
                    <label className="sr-only" htmlFor={`role-${m.id}`}>{nickname} 역할</label>
                    <select id={`role-${m.id}`} value={m.role}
                      className="min-h-9 w-full rounded-md border border-elevated bg-surface px-2 text-sm"
                      onChange={async (e) => {
                        try {
                          await setRole.mutateAsync({ userId: m.user_id, role: e.target.value as PartyRole })
                          toast.success(`${nickname}님의 역할을 바꿨어요.`)
                        } catch (err) { toast.error(toUserMessage(err)) }
                      }}>
                      <option value="SUB_LEADER">{ROLE_LABEL.SUB_LEADER}</option>
                      <option value="MEMBER">{ROLE_LABEL.MEMBER}</option>
                    </select>
                  </div>
                ) : (
                  <Badge tone={m.role === 'OWNER' ? 'gold' : 'muted'}>{ROLE_LABEL[m.role]}</Badge>
                )}
                {m.user_id !== userId && <Button variant="ghost" size="sm" onClick={() => setReporting(m)}>신고</Button>}
                {canRemove(m) && <Button variant="danger" size="sm" onClick={() => setTarget(m)}>추방</Button>}
              </li>
            )
          })}
        </ul>
      </section>

      <ReservesPanel />

      {canManage && <JoinRequests partyId={party.id} />}
      {canManage && <Invites partyId={party.id} archived={Boolean(party.archived_at)} />}

      {reporting && <ReportDialog open type="MEMBER" target={reporting.user_id} label={reporting.profiles?.nickname ?? '공대원'} onClose={() => setReporting(null)} />}
      <ConfirmDialog open={Boolean(target)} danger title="공대원을 추방할까요?" confirmLabel="추방" loading={remove.isPending}
        onCancel={() => setTarget(null)}
        onConfirm={async () => {
          if (!target) return
          try {
            await remove.mutateAsync(target.user_id)
            toast.success('공대원을 추방했어요.')
          } catch (e) { toast.error(toUserMessage(e)) }
          setTarget(null)
        }}>
        <b className="text-ink">{target?.profiles?.nickname}</b> 님이 공대에서 빠지고, 이 공대의 정보를 더 이상 볼 수 없게 돼요.
      </ConfirmDialog>
    </div>
  )
}

function JoinRequests({ partyId }: { partyId: string }) {
  const requests = useJoinRequests(partyId, true)
  const jobs = useJobs()
  const decide = useDecideRequest(partyId)
  const toast = useToast()

  return (
    <section aria-labelledby="req-title">
      <h2 id="req-title" className="text-lg font-bold">가입 신청 {requests.data?.length ? `(${requests.data.length})` : ''}</h2>
      {requests.isLoading && <LoadingBlock />}
      {requests.isError && <div className="mt-4"><ErrorNotice error={requests.error} onRetry={() => requests.refetch()} /></div>}
      {requests.data && requests.data.length === 0 && (
        <p className="mt-3 text-sm text-muted">대기 중인 신청이 없어요. 초대 링크를 공유하면 신청이 여기에 표시돼요.</p>
      )}
      {requests.data && requests.data.length > 0 && (
        <ul className="mt-4 divide-y divide-elevated border-y border-elevated">
          {requests.data.map((r) => (
            <li key={r.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <div className="min-w-48 flex-1">
                <p className="font-medium">{r.applicant?.nickname ?? '알 수 없음'}</p>
                <p className="text-sm text-muted">
                  {[r.applicant?.character_name, r.applicant?.main_job && jobs.data?.find((j) => j.code === r.applicant?.main_job)?.name_ko].filter(Boolean).join(' · ') || '캐릭터 정보 없음'}
                  {' · '}{formatSeoul(r.created_at, 'M월 d일 HH:mm')} 신청
                </p>
                {r.message && <p className="mt-1 whitespace-pre-line text-sm">{r.message}</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" loading={decide.isPending} onClick={async () => {
                  try { await decide.mutateAsync({ requestId: r.id, approve: true }); toast.success('가입을 승인했어요.') }
                  catch (e) { toast.error(toUserMessage(e)) }
                }}>승인</Button>
                <Button size="sm" variant="secondary" disabled={decide.isPending} onClick={async () => {
                  try { await decide.mutateAsync({ requestId: r.id, approve: false }); toast.success('가입을 거절했어요.') }
                  catch (e) { toast.error(toUserMessage(e)) }
                }}>거절</Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

function inviteStatus(i: PartyInvite): { label: string; tone: 'ok' | 'muted' | 'warn' | 'danger'; active: boolean } {
  if (i.revoked_at) return { label: '폐기됨', tone: 'danger', active: false }
  if (new Date(i.expires_at) <= new Date()) return { label: '만료됨', tone: 'muted', active: false }
  if (i.max_uses !== null && i.used_count >= i.max_uses) return { label: '소진됨', tone: 'warn', active: false }
  return { label: '사용 가능', tone: 'ok', active: true }
}

function Invites({ partyId, archived }: { partyId: string; archived: boolean }) {
  const invites = useInvites(partyId, true)
  const create = useCreateInvite(partyId)
  const revoke = useRevokeInvite(partyId)
  const toast = useToast()
  const [hours, setHours] = useState(72)
  const [maxUses, setMaxUses] = useState('')
  const [maxError, setMaxError] = useState<string | undefined>()

  async function copy(token: string) {
    try {
      await navigator.clipboard.writeText(inviteUrl(token))
      toast.success('초대 링크를 복사했어요.')
    } catch { toast.error('복사하지 못했어요. 링크를 직접 선택해 복사해 주세요.') }
  }

  return (
    <section aria-labelledby="inv-title">
      <h2 id="inv-title" className="text-lg font-bold">초대 링크</h2>
      <p className="mt-1 text-sm text-muted">링크로 들어온 사람은 가입 신청을 하고, 승인해야 공대원이 돼요.</p>

      {!archived && (
        <form className="mt-4 flex flex-wrap items-end gap-4" onSubmit={async (e) => {
          e.preventDefault()
          const uses = maxUses.trim() === '' ? null : Number(maxUses)
          if (uses !== null && (!Number.isInteger(uses) || uses < 1 || uses > 100)) return setMaxError('1~100 사이 숫자로 입력해 주세요.')
          setMaxError(undefined)
          try {
            const created = (await create.mutateAsync({ expires_hours: hours, max_uses: uses })) as PartyInvite
            await copy(created.token)
          } catch (err) { toast.error(toUserMessage(err)) }
        }}>
          <div className="w-44">
            <SelectInput label="유효 기간" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
              <option value={24}>1일</option>
              <option value={72}>3일</option>
              <option value={168}>7일</option>
              <option value={720}>30일</option>
            </SelectInput>
          </div>
          <div className="w-44">
            <TextInput label="사용 횟수 (선택)" type="number" inputMode="numeric" min={1} max={100} placeholder="제한 없음"
              value={maxUses} error={maxError} onChange={(e) => setMaxUses(e.target.value)} />
          </div>
          <Button type="submit" loading={create.isPending}>링크 만들기</Button>
        </form>
      )}

      {invites.isLoading && <LoadingBlock />}
      {invites.isError && <div className="mt-4"><ErrorNotice error={invites.error} onRetry={() => invites.refetch()} /></div>}
      {invites.data && invites.data.length === 0 && (
        <div className="mt-4"><EmptyState title="만든 초대 링크가 없어요" description="링크를 만들면 자동으로 복사돼요. 디스코드나 메신저로 공유해 보세요." /></div>
      )}
      {invites.data && invites.data.length > 0 && (
        <ul className="mt-4 divide-y divide-elevated border-y border-elevated">
          {invites.data.map((i) => {
            const s = inviteStatus(i)
            return (
              <li key={i.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                <div className="min-w-48 flex-1">
                  <p className="text-sm">{formatSeoul(i.created_at, 'M월 d일 HH:mm')} 생성 · {formatSeoul(i.expires_at, 'M월 d일 HH:mm')}까지</p>
                  <p className="text-sm text-muted">사용 {i.used_count}{i.max_uses !== null ? ` / ${i.max_uses}` : ''}회</p>
                </div>
                <Badge tone={s.tone}>{s.label}</Badge>
                {s.active && (
                  <div className="flex gap-2">
                    <Button size="sm" variant="secondary" onClick={() => copy(i.token)}>링크 복사</Button>
                    <Button size="sm" variant="danger" loading={revoke.isPending} onClick={async () => {
                      try { await revoke.mutateAsync(i.id); toast.success('초대 링크를 폐기했어요.') }
                      catch (e) { toast.error(toUserMessage(e)) }
                    }}>폐기</Button>
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
