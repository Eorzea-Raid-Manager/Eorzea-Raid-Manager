import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { ToastProvider } from '@/components/ui/Toast'
import { AuthProvider, PublicOnly, RequireAuth } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { SignupPage } from '@/features/auth/SignupPage'
import { UpdatePasswordPage } from '@/features/auth/UpdatePasswordPage'
import { CreatePartyPage } from '@/features/parties/CreatePartyPage'
import { InvitePage } from '@/features/parties/InvitePage'
import { MembersPage } from '@/features/parties/MembersPage'
import { OverviewPage } from '@/features/parties/OverviewPage'
import { PartiesPage } from '@/features/parties/PartiesPage'
import { PartyLayout } from '@/features/parties/PartyLayout'
import { SettingsPage } from '@/features/parties/SettingsPage'
import { AccountPage } from '@/features/profile/AccountPage'
import { ProfilePage } from '@/features/profile/ProfilePage'
import { isSupabaseConfigured } from '@/lib/supabase'
import { AppLayout } from './AppLayout'
import { AuthLayout } from './AuthLayout'
import { ConfigMissing } from './ConfigMissing'
import { NotFoundPage } from './NotFoundPage'

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
})

export function App() {
  if (!isSupabaseConfigured) return <ConfigMissing />

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Routes>
              <Route element={<PublicOnly />}>
                <Route element={<AuthLayout />}>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/signup" element={<SignupPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                </Route>
              </Route>

              <Route element={<RequireAuth />}>
                <Route path="/update-password" element={<UpdatePasswordPage />} />
                <Route element={<AppLayout />}>
                  {/* Phase 2에서 대시보드로 교체합니다. */}
                  <Route index element={<Navigate to="/parties" replace />} />
                  <Route path="parties" element={<PartiesPage />} />
                  <Route path="parties/new" element={<CreatePartyPage />} />
                  <Route path="parties/:partyId" element={<PartyLayout />}>
                    <Route index element={<OverviewPage />} />
                    <Route path="members" element={<MembersPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                  </Route>
                  <Route path="invite/:token" element={<InvitePage />} />
                  <Route path="me" element={<ProfilePage />} />
                  <Route path="account" element={<AccountPage />} />
                </Route>
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  )
}
