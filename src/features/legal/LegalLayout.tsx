import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { APP_NAME, LEGAL_EFFECTIVE_DATE } from '@/lib/config'

/** 약관·방침처럼 로그인 없이 읽는 문서의 공통 틀 */
export function LegalLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mx-auto min-h-screen max-w-2xl break-keep px-5 py-8">
      <header className="flex items-baseline justify-between">
        <Link to="/" className="text-ink">
          <span className="font-display text-sm tracking-[0.18em] text-gold">EORZEA</span>
          <span className="ml-2 text-xs text-muted">{APP_NAME}</span>
        </Link>
        <nav className="flex gap-4 text-xs">
          <Link to="/notices">공지사항</Link>
          <Link to="/terms">이용약관</Link>
          <Link to="/privacy">개인정보 처리방침</Link>
        </nav>
      </header>
      <article className="mt-10 pb-16">
        <h1 className="text-2xl font-bold">{title}</h1>
        <p className="mt-2 text-xs text-muted">시행일 {LEGAL_EFFECTIVE_DATE}</p>
        <div className="mt-8 flex flex-col gap-8 text-sm leading-relaxed [&_h2]:mb-2 [&_h2]:text-base [&_h2]:font-bold [&_li]:mt-1 [&_ol]:list-decimal [&_ol]:pl-5 [&_ul]:list-disc [&_ul]:pl-5">
          {children}
        </div>
      </article>
    </div>
  )
}
