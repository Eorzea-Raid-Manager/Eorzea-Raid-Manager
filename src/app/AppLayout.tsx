import { Link, NavLink, Outlet } from 'react-router'
import { Avatar } from '@/components/common/Avatar'
import { ContactLine } from '@/components/common/ContactLine'
import { useIsPlatformAdmin } from '@/features/admin/api'
import { useAuth } from '@/features/auth/AuthProvider'
import { NoticeBanner } from '@/features/notices/NoticeBanner'
import { useUnreadCount } from '@/features/notifications/api'
import { useProfile } from '@/features/profile/api'
import { APP_NAME } from '@/lib/config'
import { supabase } from '@/lib/supabase'
import { cn } from '@/lib/utils'

const link = ({ isActive }: { isActive: boolean }) =>
  cn('flex min-h-10 shrink-0 items-center rounded-md px-3 text-sm transition-colors',
    isActive ? 'bg-elevated font-bold text-gold' : 'text-muted hover:text-ink')

/** 로그인 후 화면의 공통 틀: 넓은 화면은 왼쪽 메뉴, 좁은 화면은 위쪽 가로 메뉴 */
export function AppLayout() {
  const { user } = useAuth()
  const profile = useProfile(user!.id)
  const unread = useUnreadCount().data ?? 0
  const isAdmin = useIsPlatformAdmin().data === true
  const nickname = profile.data?.nickname ?? user?.email ?? ''

  return (
    <div className="flex min-h-screen flex-wrap">
      <aside className="flex-[1_1_15rem] border-b border-elevated bg-surface px-3 py-4 md:max-w-60 md:border-b-0 md:border-r md:py-6">
        <div className="flex flex-col gap-4 md:sticky md:top-6 md:gap-8">
          <Link to="/welcome" aria-label={`${APP_NAME} 소개 페이지로`} className="block px-3 hover:opacity-80">
            <span className="block font-display text-sm tracking-[0.18em] text-gold">EORZEA</span>
            <span className="block text-xs text-muted">{APP_NAME}</span>
          </Link>
          <nav aria-label="주 메뉴" className="flex gap-1 overflow-x-auto md:flex-col">
            <NavLink to="/" end className={link}>대시보드</NavLink>
            <NavLink to="/calendar" className={link}>내 캘린더</NavLink>
            <NavLink to="/parties" className={link}>내 공대</NavLink>
            <NavLink to="/discover" className={link}>공대 찾기</NavLink>
            <NavLink to="/notifications" className={link}>
              알림{unread > 0 && <span className="ml-1.5 rounded-sm border border-gold px-1.5 text-xs text-gold" aria-label={`안 읽은 알림 ${unread}개`}>{unread > 99 ? '99+' : unread}</span>}
            </NavLink>
            <NavLink to="/me" className={link}>프로필</NavLink>
            <NavLink to="/account" className={link}>계정 설정</NavLink>
            {isAdmin && <NavLink to="/admin" className={link}>운영 관리</NavLink>}
          </nav>
          <div className="hidden flex-col gap-4 px-3 text-xs md:flex">
            <Link to="/inquiries/new" className="font-medium text-gold">문의·버그 신고</Link>
            <ul className="flex gap-x-4 whitespace-nowrap">
              <li><Link to="/notices" className="text-muted">공지사항</Link></li>
              <li><Link to="/terms" className="text-muted">이용약관</Link></li>
              <li><Link to="/privacy" className="text-muted">개인정보</Link></li>
            </ul>
            <ContactLine stacked className="flex flex-col gap-1 border-t border-elevated pt-3 text-[11px] leading-relaxed text-muted" />
          </div>
          <div className="flex items-center gap-3 px-3 md:mt-4">
            <Avatar name={nickname || '?'} path={profile.data?.avatar_path} size={32} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm">{nickname}</p>
              <button type="button" onClick={() => supabase.auth.signOut()} className="cursor-pointer text-xs text-muted hover:text-ink">로그아웃</button>
            </div>
          </div>
        </div>
      </aside>
      <div className="min-w-0 flex-[999_1_34rem]">
        <NoticeBanner />
        <main className="px-5 py-8 md:px-10 md:py-10">
          <div className="mx-auto max-w-5xl"><Outlet /></div>
        </main>
      </div>
    </div>
  )
}
