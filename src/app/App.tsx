import { lazy, Suspense, type ComponentType } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { BrowserRouter, Route, Routes } from 'react-router'
import { LandingPage } from '@/features/landing/LandingPage'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { LoadingBlock } from '@/components/common/States'
import { ToastProvider } from '@/components/ui/Toast'
import { AgreePage } from '@/features/auth/AgreePage'
import { AuthProvider, PublicOnly, RequireAuth } from '@/features/auth/AuthProvider'
import { LoginPage } from '@/features/auth/LoginPage'
import { ResetPasswordPage } from '@/features/auth/ResetPasswordPage'
import { SignupPage } from '@/features/auth/SignupPage'
import { UpdatePasswordPage } from '@/features/auth/UpdatePasswordPage'
import { DashboardPage } from '@/features/dashboard/DashboardPage'
import { InvitePage } from '@/features/parties/InvitePage'
import { OverviewPage } from '@/features/parties/OverviewPage'
import { PartiesPage } from '@/features/parties/PartiesPage'
import { PartyLayout } from '@/features/parties/PartyLayout'
import { isSupabaseConfigured } from '@/lib/supabase'
import { AppLayout } from './AppLayout'
import { AuthLayout } from './AuthLayout'
import { ConfigMissing } from './ConfigMissing'
import { NotFoundPage } from './NotFoundPage'


// 화면 단위로 나눠서 필요할 때만 내려받습니다.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = <K extends string, P extends object = object>(load: () => Promise<Record<K, ComponentType<P>>>, name: K) =>
  lazy(() => load().then((m) => ({ default: m[name] })))
const DiscordPage = page(() => import('@/features/discord/DiscordPage'), 'DiscordPage')
const DiscoverPage = page(() => import('@/features/discover/DiscoverPage'), 'DiscoverPage')
const NotificationsPage = page(() => import('@/features/notifications/NotificationsPage'), 'NotificationsPage')
const RaidPage = page(() => import('@/features/raid/RaidPage'), 'RaidPage')
const AnnouncementsPage = page(() => import('@/features/raid/AnnouncementsPage'), 'AnnouncementsPage')
const StatsPage = page(() => import('@/features/raid/StatsPage'), 'StatsPage')
const MyCalendarPage = page(() => import('@/features/dashboard/MyCalendarPage'), 'MyCalendarPage')
const CreatePartyPage = page(() => import('@/features/parties/CreatePartyPage'), 'CreatePartyPage')
const MembersPage = page(() => import('@/features/parties/MembersPage'), 'MembersPage')
const SettingsPage = page(() => import('@/features/parties/SettingsPage'), 'SettingsPage')
const ScheduleDetailPage = page(() => import('@/features/schedules/ScheduleDetailPage'), 'ScheduleDetailPage')
const ScheduleFormPage = page(() => import('@/features/schedules/ScheduleFormPage'), 'ScheduleFormPage')
const SchedulePage = page(() => import('@/features/schedules/SchedulePage'), 'SchedulePage')
const AccountPage = page(() => import('@/features/profile/AccountPage'), 'AccountPage')
const ProfilePage = page(() => import('@/features/profile/ProfilePage'), 'ProfilePage')
const AuditPage = page(() => import('@/features/audit/AuditPage'), 'AuditPage')
const PollsPage = page(() => import('@/features/polls/PollsPage'), 'PollsPage')
const PollDetailPage = page(() => import('@/features/polls/PollDetailPage'), 'PollDetailPage')
const TermsPage = page(() => import('@/features/legal/TermsPage'), 'TermsPage')
const PrivacyPage = page(() => import('@/features/legal/PrivacyPage'), 'PrivacyPage')
const NoticesPage = page(() => import('@/features/notices/NoticesPage'), 'NoticesPage')
const NoticeDetailPage = page(() => import('@/features/notices/NoticeDetailPage'), 'NoticeDetailPage')
const InquiryNewPage = page(() => import('@/features/inquiries/InquiryNewPage'), 'InquiryNewPage')
const InquiriesPage = page(() => import('@/features/inquiries/InquiriesPage'), 'InquiriesPage')
const LootPage = page(() => import('@/features/loot/LootPage'), 'LootPage')
const SharedRosterPage = page(() => import('@/features/share/SharedRosterPage'), 'SharedRosterPage')
const AdminPage = page(() => import('@/features/admin/AdminPage'), 'AdminPage')

const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: 30_000, retry: 1, refetchOnWindowFocus: false } },
})

export function App() {
  if (!isSupabaseConfigured) return <ConfigMissing />

  return (
    <ErrorBoundary>
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <Suspense fallback={<LoadingBlock />}>
            <Routes>
              <Route path="/welcome" element={<LandingPage />} />
              <Route path="/terms" element={<TermsPage />} />
              <Route path="/privacy" element={<PrivacyPage />} />
              <Route path="/notices" element={<NoticesPage />} />
              <Route path="/notices/:noticeId" element={<NoticeDetailPage />} />
              <Route path="/s/:token" element={<SharedRosterPage />} />

              <Route element={<PublicOnly />}>
                <Route element={<AuthLayout />}>
                  <Route path="/login" element={<LoginPage />} />
                  <Route path="/signup" element={<SignupPage />} />
                  <Route path="/reset-password" element={<ResetPasswordPage />} />
                </Route>
              </Route>

              <Route element={<RequireAuth />}>
                <Route path="/update-password" element={<UpdatePasswordPage />} />
                <Route path="/agree" element={<AgreePage />} />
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
                    <Route path="polls" element={<PollsPage />} />
                    <Route path="polls/:pollId" element={<PollDetailPage />} />
                    <Route path="raids" element={<RaidPage />} />
                    <Route path="loot" element={<LootPage />} />
                    <Route path="announcements" element={<AnnouncementsPage />} />
                    <Route path="stats" element={<StatsPage />} />
                    <Route path="discord" element={<DiscordPage />} />
                    <Route path="audit" element={<AuditPage />} />
                    <Route path="members" element={<MembersPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                  </Route>
                  <Route path="invite/:token" element={<InvitePage />} />
                  <Route path="me" element={<ProfilePage />} />
                  <Route path="account" element={<AccountPage />} />
                  <Route path="inquiries" element={<InquiriesPage />} />
                  <Route path="inquiries/new" element={<InquiryNewPage />} />
                  <Route path="inquiries/:inquiryId" element={<InquiriesPage />} />
                  <Route path="admin" element={<AdminPage />} />
                </Route>
              </Route>

              <Route path="*" element={<NotFoundPage />} />
            </Routes>
            </Suspense>
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
    </ErrorBoundary>
  )
}
