import { DiscordPage } from '@/features/discord/DiscordPage'
import { DiscoverPage } from '@/features/discover/DiscoverPage'
import { NotificationsPage } from '@/features/notifications/NotificationsPage'
import { RaidPage } from '@/features/raid/RaidPage'
import { AnnouncementsPage } from '@/features/raid/AnnouncementsPage'
import { StatsPage } from '@/features/raid/StatsPage'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { ToastProvider } from '@/components/ui/Toast'
import { AuthProvider, PublicOnly, RequireAuth } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { SignupPage } from '@/features/auth/SignupPage'
import { UpdatePasswordPage } from '@/features/auth/UpdatePasswordPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { MyCalendarPage } from '@/features/dashboard/MyCalendarPage'
import { CreatePartyPage } from '@/features/parties/CreatePartyPage'
import { InvitePage } from '@/features/parties/InvitePage'
import { MembersPage } from '@/features/parties/MembersPage'
import { OverviewPage } from '@/features/parties/OverviewPage'
import { PartiesPage } from '@/features/parties/PartiesPage'
import { PartyLayout } from '@/features/parties/PartyLayout'
import { SettingsPage } from '@/features/parties/SettingsPage'
import { ScheduleDetailPage } from '@/features/schedules/ScheduleDetailPage'
import { ScheduleFormPage } from '@/features/schedules/ScheduleFormPage'
import { SchedulePage } from '@/features/schedules/SchedulePage'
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
                  <Route index element={<DashboardPage />} />
                  <Route path="calendar" element={<MyCalendarPage />} />
                  <Route path="notifications" element={<NotificationsPage />} />
                  <Route path="discover" element={<DiscoverPage />} />
                  <Route path="parties" element={<PartiesPage />} />
                  <Route path="parties/new" element={<CreatePartyPage />} />
                  <Route path="parties/:partyId" element={<PartyLayout />}>
                    <Route index element={<OverviewPage />} />
                    <Route path="schedules" element={<SchedulePage />} />
                    <Route path="schedules/new" element={<ScheduleFormPage mode="create" />} />
                    <Route path="schedules/:scheduleId" element={<ScheduleDetailPage />} />
                    <Route path="schedules/:scheduleId/edit" element={<ScheduleFormPage mode="edit" />} />
                    <Route path="raids" element={<RaidPage />} />
                    <Route path="announcements" element={<AnnouncementsPage />} />
                    <Route path="stats" element={<StatsPage />} />
                    <Route path="discord" element={<DiscordPage />} />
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
