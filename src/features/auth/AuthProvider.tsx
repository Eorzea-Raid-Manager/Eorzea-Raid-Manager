import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation, useNavigate } from 'react-router'
import type { Session, User } from '@supabase/supabase-js'
import { LoadingBlock } from '@/components/common/States'
import { LandingPage } from '@/features/landing/LandingPage'
import { rememberPostLoginPath, takePostLoginPath } from '@/lib/invite'
import { supabase } from '@/lib/supabase'
import { needsTermsConsent } from './consent'

type AuthState = { session: Session | null; user: User | null; loading: boolean }
const AuthContext = createContext<AuthState>({ session: null, user: null, loading: true })

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session)
      setLoading(false)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, next) => setSession(next))
    return () => data.subscription.unsubscribe()
  }, [])

  return <AuthContext.Provider value={{ session, user: session?.user ?? null, loading }}>{children}</AuthContext.Provider>
}

export function useAuth() {
  return useContext(AuthContext)
}

/** 로그인한 사용자만 접근할 수 있는 라우트. 로그인 후 원래 가려던 곳으로 돌아옵니다. */
export function RequireAuth() {
  const { session, loading } = useAuth()
  const location = useLocation()
  if (loading) return <LoadingBlock />
  if (!session) {
    // 첫 화면은 로그인 화면 대신 소개 페이지를 보여 줍니다.
    if (location.pathname === '/') return <LandingPage />
    rememberPostLoginPath(location.pathname + location.search)
    return <Navigate to="/login" replace />
  }
  // 소셜 로그인으로 처음 들어왔다면 약관 동의부터 받습니다.
  if (needsTermsConsent(session.user) && location.pathname !== '/agree') {
    return <Navigate to="/agree" replace state={{ from: location.pathname + location.search }} />
  }
  return <Outlet />
}

/** 로그인·가입 화면. 이미 로그인했다면 원래 가려던 곳(없으면 홈)으로 보냅니다. */
export function PublicOnly() {
  const { session, loading } = useAuth()
  const navigate = useNavigate()
  const handled = useRef(false)

  useEffect(() => {
    if (session && !handled.current) {
      handled.current = true
      navigate(takePostLoginPath() ?? '/', { replace: true })
    }
  }, [session, navigate])

  if (loading || session) return <LoadingBlock />
  return <Outlet />
}
