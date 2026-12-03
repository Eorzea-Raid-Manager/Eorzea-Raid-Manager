import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { APP_NAME } from '@/lib/config'

/** 공지사항처럼 로그인 없이 읽는 화면의 공통 틀 */
export function NoticeLayout({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto min-h-screen max-w-2xl break-keep px-5 py-8">
      <header className="flex items-baseline justify-between">
        <Link to="/" className="text-ink">
          <span className="font-display text-sm tracking-[0.18em] text-gold">EORZEA</span>
          <span className="ml-2 text-xs text-muted">{APP_NAME}</span>
        </Link>
        <nav className="flex gap-4 text-xs">
          <Link to="/terms">이용약관</Link>
          <Link to="/privacy">개인정보 처리방침</Link>
        </nav>
      </header>
      <div className="mt-10 pb-16">{children}</div>
    </div>
  )
}
