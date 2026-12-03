import { useEffect, useState } from 'react'
import { PageHeader } from '@/components/common/PageHeader'
import { EmptyState, ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Badge } from '@/components/ui/Badge'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { ADMIN_ACTION_LABEL } from '@/lib/labels'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { AdminUserRow } from '@/types/db'
import { ADMIN_PAGE, useAdminActions, useAdminOverview, useAdminReports, useAdminUsers, useDeleteUser, useIsPlatformAdmin, useSetSuspension } from './api'
import { ReasonDialog } from './ReasonDialog'
import { InquiriesTab } from '@/features/inquiries/InquiriesTab'
import { useOpenInquiryCount } from '@/features/inquiries/api'
import { NoticesTab } from '@/features/notices/NoticesTab'
import { ReportsTab } from './ReportsTab'

/** 플랫폼 관리자 전용: 가입자 확인, 신고 처리, 정지·강제 탈퇴 */
export function AdminPage() {
  const me = useIsPlatformAdmin()
  if (me.isLoading) return <LoadingBlock />
  if (me.error) return <ErrorNotice error={me.error} onRetry={() => me.refetch()} />
  if (!me.data) return <EmptyState title="권한이 없어요" description="이 화면은 운영자만 볼 수 있어요." />
  return <AdminContent />
}

function AdminContent() {
  const [tab, setTab] = useState<'users' | 'reports' | 'notices' | 'inquiries'>('users')
  const open = useAdminReports('OPEN', 0).data?.total ?? 0
  const openInquiries = useOpenInquiryCount(true).data ?? 0

  const tabClass = (on: boolean) => cn('-mb-px border-b-2 px-1 py-3 text-sm font-medium', on ? 'border-gold text-ink' : 'border-transparent text-muted hover:text-ink')
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="운영 관리" description="가입자를 확인하고, 신고를 처리하고, 규정을 어긴 계정을 정지하거나 탈퇴시킬 수 있어요." />
      <Overview />
      <div role="tablist" aria-label="운영 메뉴" className="-mb-2 flex gap-5 border-b border-elevated">
        <button role="tab" aria-selected={tab === 'users'} className={tabClass(tab === 'users')} onClick={() => setTab('users')}>가입자</button>
        <button role="tab" aria-selected={tab === 'reports'} className={tabClass(tab === 'reports')} onClick={() => setTab('reports')}>
          신고{open > 0 && <span className="ml-1.5 text-xs text-warn tabular-nums">{open}</span>}
        </button>
        <button role="tab" aria-selected={tab === 'notices'} className={tabClass(tab === 'notices')} onClick={() => setTab('notices')}>공지</button>
        <button role="tab" aria-selected={tab === 'inquiries'} className={tabClass(tab === 'inquiries')} onClick={() => setTab('inquiries')}>
          문의{openInquiries > 0 && <span className="ml-1.5 font-mono tabular-nums text-warn">{openInquiries}</span>}
        </button>
      </div>
      {tab === 'users' ? <UsersTab /> : tab === 'reports' ? <ReportsTab /> : tab === 'notices' ? <NoticesTab /> : <InquiriesTab />}
      <Actions />
    </div>
  )
}

function Overview() {
  const q = useAdminOverview(true)
  if (q.error) return <ErrorNotice error={q.error} onRetry={() => q.refetch()} />
  const d = q.data
  const items = [
    ['전체 가입자', d?.total_users], ['최근 7일 가입', d?.new_users_7d],
    ['운영 중인 공대', d?.active_parties], ['처리 대기 신고', d?.open_reports],
  ] as const
  return (
    <dl className="grid grid-cols-2 border-y border-elevated md:grid-cols-4">
      {items.map(([label, value], i) => (
        <div key={label} className={'px-1 py-4 md:px-4 ' + (i % 2 ? 'pl-4 ' : '') + (i > 0 ? 'md:border-l md:border-elevated' : '') + (i >= 2 ? ' border-t border-elevated md:border-t-0' : '')}>
          <dt className="text-xs text-muted">{label}</dt>
          <dd className={'mt-1 text-2xl font-bold tabular-nums' + (label === '처리 대기 신고' && value ? ' text-warn' : '')}>{value ?? '–'}</dd>
        </div>
      ))}
    </dl>
  )
}

const dateOnly = (v: string | null) => (v ? formatSeoul(v, 'yyyy.MM.dd') : '–')
const isForever = (v: string) => new Date(v).getFullYear() > 2100

type UserAction = { kind: 'delete' | 'suspend' | 'unsuspend'; user: AdminUserRow }

function UsersTab() {
  const [input, setInput] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [unverified, setUnverified] = useState(false)
  const [action, setAction] = useState<UserAction | null>(null)

  // 입력이 멈춘 뒤 0.3초 후에 검색합니다.
  useEffect(() => {
    const t = setTimeout(() => { setQuery(input.trim()); setPage(0) }, 300)
    return () => clearTimeout(t)
  }, [input])

  const users = useAdminUsers(query, page, true, unverified)
  const total = users.data?.total ?? 0
  const pages = Math.max(1, Math.ceil(total / ADMIN_PAGE))

  return (
    <section aria-label="가입자" className="flex flex-col gap-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-sm text-muted tabular-nums">{unverified ? '미인증' : '전체'} {total}명</p>
          <label className="flex min-h-9 cursor-pointer items-center gap-2 text-sm">
            <input type="checkbox" checked={unverified} onChange={(e) => { setUnverified(e.target.checked); setPage(0) }} className="size-4 accent-[var(--color-gold)]" />
            메일 미인증만 보기
          </label>
          {unverified && <p className="text-xs text-muted">가입 3일이 지나도 인증·로그인이 없는 계정은 매일 자동으로 삭제돼요.</p>}
        </div>
        <div className="w-full sm:w-72">
          <TextInput label="검색" placeholder="닉네임, 이메일, 캐릭터명" value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
      </div>

      {users.isLoading ? <LoadingBlock /> : users.error ? <ErrorNotice error={users.error} onRetry={() => users.refetch()} /> :
        users.data!.rows.length === 0 ? <EmptyState title={query ? '검색 결과가 없어요' : '가입자가 없어요'} /> : (
          <UserList rows={users.data!.rows} onAction={(kind, user) => setAction({ kind, user })} dim={users.isPlaceholderData} />
        )}

      {pages > 1 && (
        <div className="flex items-center justify-center gap-3 text-sm">
          <Button variant="secondary" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>이전</Button>
          <span className="tabular-nums text-muted">{page + 1} / {pages}</span>
          <Button variant="secondary" size="sm" disabled={page + 1 >= pages} onClick={() => setPage((p) => p + 1)}>다음</Button>
        </div>
      )}
      <UserDialogs action={action} onClose={() => setAction(null)} />
    </section>
  )
}

function RowActions({ u, onAction }: { u: AdminUserRow; onAction: (k: UserAction['kind'], u: AdminUserRow) => void }) {
  if (u.is_admin) return null
  return (
    <div className="flex justify-end gap-1">
      {u.banned_until
        ? <Button variant="ghost" size="sm" onClick={() => onAction('unsuspend', u)}>정지 해제</Button>
        : <Button variant="ghost" size="sm" onClick={() => onAction('suspend', u)}>정지</Button>}
      <Button variant="ghost" size="sm" className="text-danger hover:text-danger" onClick={() => onAction('delete', u)}>탈퇴</Button>
    </div>
  )
}

function Flags({ u }: { u: AdminUserRow }) {
  return (
    <>
      {u.is_admin && <span className="ml-2 text-xs text-gold">운영자</span>}
      {u.banned_until && <span className="ml-2 align-middle"><Badge tone="danger">{isForever(u.banned_until) ? '영구 정지' : `정지 ~${dateOnly(u.banned_until)}`}</Badge></span>}
    </>
  )
}

function UserList({ rows, onAction, dim }: { rows: AdminUserRow[]; onAction: (k: UserAction['kind'], u: AdminUserRow) => void; dim: boolean }) {
  return (
    <div className={dim ? 'opacity-60 transition-opacity' : 'transition-opacity'}>
      <table className="hidden w-full text-left text-sm md:table">
        <thead className="border-b border-elevated text-xs text-muted">
          <tr>
            <th className="py-2 pr-4 font-normal">닉네임 · 캐릭터</th>
            <th className="py-2 pr-4 font-normal">이메일</th>
            <th className="py-2 pr-4 font-normal">가입</th>
            <th className="py-2 pr-4 font-normal">최근 로그인</th>
            <th className="py-2 pr-4 text-right font-normal">공대</th>
            <th className="py-2 font-normal"><span className="sr-only">작업</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-elevated">
          {rows.map((u) => (
            <tr key={u.id}>
              <td className="py-3 pr-4">
                <p className="font-medium">{u.nickname}<Flags u={u} /></p>
                <p className="text-xs text-muted">{[u.character_name, u.home_world].filter(Boolean).join(' · ') || '캐릭터 미입력'}</p>
              </td>
              <td className="max-w-56 py-3 pr-4">
                <p className="truncate">{u.email}</p>
                {!u.email_confirmed_at && <p className="text-xs text-warn">메일 미인증</p>}
              </td>
              <td className="py-3 pr-4 tabular-nums text-muted">{dateOnly(u.created_at)}</td>
              <td className="py-3 pr-4 tabular-nums text-muted">{dateOnly(u.last_sign_in_at)}</td>
              <td className="py-3 pr-4 text-right tabular-nums">
                {u.party_count}{u.owned_party_count > 0 && <span className="text-xs text-muted"> (공대장 {u.owned_party_count})</span>}
              </td>
              <td className="py-3"><RowActions u={u} onAction={onAction} /></td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="divide-y divide-elevated border-y border-elevated md:hidden">
        {rows.map((u) => (
          <li key={u.id} className="py-3">
            <div className="min-w-0 text-sm">
              <p className="font-medium">{u.nickname}<Flags u={u} /></p>
              <p className="truncate text-xs text-muted">{u.email}{!u.email_confirmed_at && <span className="text-warn"> · 미인증</span>}</p>
              <p className="mt-1 text-xs text-muted tabular-nums">
                가입 {dateOnly(u.created_at)} · 공대 {u.party_count}{u.owned_party_count > 0 && ` (공대장 ${u.owned_party_count})`}
              </p>
            </div>
            {!u.is_admin && <div className="mt-2"><RowActions u={u} onAction={onAction} /></div>}
          </li>
        ))}
      </ul>
    </div>
  )
}

function UserDialogs({ action, onClose }: { action: UserAction | null; onClose: () => void }) {
  const del = useDeleteUser()
  const sus = useSetSuspension()
  const toast = useToast()
  const u = action?.user

  return (
    <>
      <ReasonDialog open={action?.kind === 'delete'} title="계정을 탈퇴시킬까요?" confirmLabel="탈퇴시키기" reasonLabel="탈퇴 사유" placeholder="예: 반복된 욕설 신고" requireName={u?.nickname}
        onSubmit={async (reason) => {
          const r = await del.mutateAsync({ userId: u!.id, reason })
          const extra = [r.transferred && `공대 ${r.transferred}곳 위임`, r.deleted && `공대 ${r.deleted}곳 삭제`].filter(Boolean).join(', ')
          toast.success(`${u!.nickname} 님을 탈퇴시켰어요.${extra ? ` (${extra})` : ''}`)
        }} onClose={onClose}>
        <p><span className="text-ink">{u?.nickname}</span> 님의 계정과 프로필, 참석 응답, 알림이 모두 지워지고 되돌릴 수 없어요.</p>
        {!!u?.owned_party_count && (
          <p className="mt-3 border-l-2 border-warn pl-3 text-ink">
            공대장인 공대가 {u.owned_party_count}곳 있어요. 부공대장(없으면 먼저 들어온 공대원)에게 넘기고, 혼자인 공대는 삭제해요.
          </p>
        )}
        <p className="mt-3 text-xs">같은 이메일로 다시 가입하는 것은 막지 않아요. 막으려면 탈퇴 대신 정지를 쓰세요.</p>
      </ReasonDialog>

      <ReasonDialog open={action?.kind === 'suspend'} withDays title="계정을 정지할까요?" confirmLabel="정지하기" placeholder="예: 반복적인 욕설"
        onSubmit={async (reason, days) => { await sus.mutateAsync({ user: u!.id, suspend: true, days, reason }); toast.success(`${u!.nickname} 님을 정지했어요.`) }} onClose={onClose}>
        <p><span className="text-ink">{u?.nickname}</span> 님은 정지 기간 동안 로그인할 수 없어요. 이미 접속 중이면 최대 1시간 안에 풀려요. 데이터는 그대로 남아요.</p>
      </ReasonDialog>

      <ReasonDialog open={action?.kind === 'unsuspend'} danger={false} title="정지를 해제할까요?" confirmLabel="해제하기" placeholder="예: 소명 확인"
        onSubmit={async (reason) => { await sus.mutateAsync({ user: u!.id, suspend: false, days: null, reason }); toast.success(`${u!.nickname} 님의 정지를 풀었어요.`) }} onClose={onClose}>
        <p><span className="text-ink">{u?.nickname}</span> 님이 다시 로그인할 수 있어요.</p>
      </ReasonDialog>
    </>
  )
}

function Actions() {
  const q = useAdminActions(true)
  return (
    <section aria-labelledby="actions-title" className="flex flex-col gap-3">
      <h2 id="actions-title" className="text-lg font-bold">처리 기록</h2>
      {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> :
        q.data!.length === 0 ? <p className="text-sm text-muted">아직 처리한 일이 없어요.</p> : (
          <ul className="divide-y divide-elevated border-y border-elevated">
            {q.data!.map((a) => (
              <li key={a.id} className="flex flex-wrap gap-x-3 gap-y-0.5 py-3 text-sm">
                <span className="w-full shrink-0 text-xs text-muted tabular-nums sm:w-28">{formatSeoul(a.created_at, 'M/d HH:mm')}</span>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="font-medium">{a.before?.nickname ?? a.before?.label ?? '알 수 없음'}</span>
                  <span className="text-muted"> · {ADMIN_ACTION_LABEL[a.action] ?? a.action}{a.after?.reason ? ` · ${a.after.reason}` : ''}</span>
                  <span className="block text-xs text-muted">처리: {a.actor_nickname ?? '알 수 없음'}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
    </section>
  )
}
