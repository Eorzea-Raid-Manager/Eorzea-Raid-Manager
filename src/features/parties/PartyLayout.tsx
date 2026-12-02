import { Link, NavLink, Outlet, useParams } from 'react-router'
import { PageHeader } from '@/components/common/PageHeader'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { buttonClass } from '@/components/ui/Button'
import { useAuth } from '@/features/auth/AuthProvider'
import { can } from '@/lib/permissions'
import { PARTY_TYPE_LABEL, ROLE_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import { useMembers, useParty, usePermissions } from './api'
import type { PartyContext } from './PartyContext'

const tab = ({ isActive }: { isActive: boolean }) =>
  cn('-mb-px border-b-2 px-1 py-3 text-sm font-medium transition-colors',
    isActive ? 'border-gold text-ink' : 'border-transparent text-muted hover:text-ink')

/** 공대 하나를 보는 화면의 공통 틀: 공대 정보를 한 번만 불러와 하위 화면에 넘깁니다. */
export function PartyLayout() {
  const { partyId = '' } = useParams()
  const { user } = useAuth()
  const party = useParty(partyId)
  const members = useMembers(partyId)
  const permissions = usePermissions(partyId)

  if (party.isLoading || members.isLoading || permissions.isLoading) return <LoadingBlock />
  const error = party.error ?? members.error ?? permissions.error
  if (error) return <ErrorNotice error={error} onRetry={() => { party.refetch(); members.refetch(); permissions.refetch() }} />

  const me = members.data?.find((m) => m.user_id === user!.id)
  // 소속이 아니면 RLS 때문에 공대 자체가 조회되지 않습니다.
  if (!party.data || !me) {
    return (
      <div className="flex flex-col items-start gap-4">
        <PageHeader title="공대를 찾을 수 없어요" description="없는 공대이거나, 소속된 공대가 아니에요. 초대 링크로 가입 신청을 해 주세요." />
        <Link to="/parties" className={buttonClass('secondary')}>내 공대 목록으로</Link>
      </div>
    )
  }

  const context: PartyContext = {
    party: party.data, members: members.data ?? [], permissions: permissions.data ?? {}, myRole: me.role, userId: user!.id,
  }

  return (
    <div className="flex flex-col gap-6">
      <PageHeader title={party.data.name}
        description={`${PARTY_TYPE_LABEL[party.data.type]} · ${members.data?.length ?? 0}/${party.data.max_members}명`}
        actions={<><Badge tone={me.role === 'OWNER' ? 'gold' : 'muted'}>{ROLE_LABEL[me.role]}</Badge>{party.data.archived_at && <Badge tone="warn">보관됨</Badge>}</>} />
      {party.data.deletion_scheduled_at && (
        <p role="status" className="border border-warn px-4 py-3 text-sm leading-relaxed">
          이 공대는 <b>{formatSeoul(party.data.deletion_scheduled_at, 'M월 d일 HH:mm')}</b>에 삭제될 예정이에요.
          {me.role === 'OWNER' ? ' 설정에서 취소할 수 있어요.' : ' 공대장이 취소하지 않으면 모든 기록이 사라져요.'}
        </p>
      )}
      <nav aria-label="공대 메뉴" className="-mt-2 flex gap-5 overflow-x-auto border-b border-elevated whitespace-nowrap">
        <NavLink to={`/parties/${partyId}`} end className={tab}>개요</NavLink>
        <NavLink to={`/parties/${partyId}/schedules`} className={tab}>일정</NavLink>
        <NavLink to={`/parties/${partyId}/polls`} className={tab}>투표</NavLink>
        <NavLink to={`/parties/${partyId}/raids`} className={tab}>레이드</NavLink>
        <NavLink to={`/parties/${partyId}/loot`} className={tab}>분배</NavLink>
        <NavLink to={`/parties/${partyId}/announcements`} className={tab}>공지</NavLink>
        <NavLink to={`/parties/${partyId}/stats`} className={tab}>통계</NavLink>
        <NavLink to={`/parties/${partyId}/members`} className={tab}>공대원</NavLink>
        {can(me.role, permissions.data, 'DISCORD_NOTIFY') && <NavLink to={`/parties/${partyId}/discord`} className={tab}>디스코드</NavLink>}
        {me.role === 'OWNER' && <NavLink to={`/parties/${partyId}/audit`} className={tab}>변경 기록</NavLink>}
        {me.role === 'OWNER' && <NavLink to={`/parties/${partyId}/settings`} className={tab}>설정</NavLink>}
      </nav>
      <Outlet context={context} />
    </div>
  )
}
