import { Link, Outlet } from 'react-router'
import { ContactLine } from '@/components/common/ContactLine'
import { APP_NAME } from '@/lib/config'

/** 로그인·가입처럼 로그인 전에 보는 화면의 공통 틀 */
export function AuthLayout() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8">
          <p className="font-display text-sm tracking-[0.18em] text-gold">EORZEA</p>
          <p className="mt-1 text-xs text-muted">{APP_NAME}</p>
        </div>
        <Outlet />
        <ContactLine className="mt-10 text-xs text-muted" />
        <p className="mt-3 flex gap-4 text-xs"><Link to="/notices">공지사항</Link><Link to="/terms">이용약관</Link><Link to="/privacy">개인정보 처리방침</Link></p>
      </div>
    </div>
  )
}
