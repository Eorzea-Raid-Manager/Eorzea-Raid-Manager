import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button, buttonClass } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Fields'
import { PARTY_TYPE_LABEL, ROLE_LABEL } from '@/lib/labels'
import { extractInviteToken } from '@/lib/invite'
import { useAuth } from '@/features/auth/AuthProvider'
import { useMyParties, useMyPendingRequestCount } from './api'

export function PartiesPage() {
  const { user } = useAuth()
  const userId = user!.id
  const parties = useMyParties(userId)
  const pending = useMyPendingRequestCount(userId)

  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="내 공대" description="여러 공대에 소속될 수 있고, 공대마다 일정과 권한이 따로 관리돼요."
        actions={<Link to="/parties/new" className={buttonClass('primary')}>공대 만들기</Link>} />

      {(pending.data ?? 0) > 0 && (
        <p className="border border-elevated px-4 py-3 text-sm text-muted">
          가입 신청 {pending.data}건이 승인을 기다리고 있어요. 승인되면 이 목록에 나타나요.
        </p>
      )}

      {parties.isLoading && <LoadingBlock />}
      {parties.isError && <ErrorNotice error={parties.error} onRetry={() => parties.refetch()} />}
      {parties.data && parties.data.length === 0 && (
        <EmptyState title="아직 소속된 공대가 없어요"
          description="새 공대를 만들거나, 공대장에게 받은 초대 링크로 가입 신청을 해 보세요."
          action={<Link to="/parties/new" className={buttonClass('primary')}>첫 공대 만들기</Link>} />
      )}
      {parties.data && parties.data.length > 0 && (
        <ul className="divide-y divide-elevated border-y border-elevated">
          {parties.data.map(({ party, memberCount, myRole }) => (
            <li key={party.id}>
              <Link to={`/parties/${party.id}`} className="flex flex-wrap items-center justify-between gap-3 px-1 py-4 text-ink hover:bg-surface">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{party.name}</span>
                  <span className="mt-0.5 block text-sm text-muted">
                    {PARTY_TYPE_LABEL[party.type]} · {memberCount}/{party.max_members}명
                    {party.recruit_status === 'OPEN' && !party.archived_at ? ' · 모집 중' : ''}
                  </span>
                </span>
                <span className="flex gap-2">
                  {party.deletion_scheduled_at ? <Badge tone="warn">삭제 예정</Badge> : party.archived_at && <Badge tone="warn">보관됨</Badge>}
                  <Badge tone={myRole === 'OWNER' ? 'gold' : 'muted'}>{ROLE_LABEL[myRole]}</Badge>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      <JoinByLink />
    </div>
  )
}

function JoinByLink() {
  const navigate = useNavigate()
  const [value, setValue] = useState('')
  const [error, setError] = useState<string | undefined>()

  function submit(e: FormEvent) {
    e.preventDefault()
    const token = extractInviteToken(value)
    if (!token) return setError('초대 링크가 올바르지 않아요. 받은 링크를 그대로 붙여넣어 주세요.')
    navigate(`/invite/${token}`)
  }

  return (
    <section aria-labelledby="join-title" className="border-t border-elevated pt-6">
      <h2 id="join-title" className="text-lg font-bold">초대 링크로 가입</h2>
      <form onSubmit={submit} className="mt-3 flex flex-wrap items-end gap-3">
        <div className="min-w-64 flex-1">
          <TextInput label="초대 링크" placeholder="https://…/invite/…" value={value} error={error}
            onChange={(e) => { setValue(e.target.value); setError(undefined) }} />
        </div>
        <Button type="submit" variant="secondary">확인하기</Button>
      </form>
    </section>
  )
}
