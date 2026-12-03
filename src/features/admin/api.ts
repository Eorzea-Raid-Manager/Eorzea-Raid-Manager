import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { AdminActionRow, AdminOverview, AdminReportRow, AdminUserRow, ReportStatus } from '@/types/db'

export const ADMIN_PAGE = 30

/** 메뉴 노출용. 실제 권한은 서버 함수가 매번 다시 확인합니다. */
export function useIsPlatformAdmin() {
  return useQuery({
    queryKey: ['admin', 'me'],
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('am_i_platform_admin')
      if (error) throw error
      return data === true
    },
  })
}

export function useAdminOverview(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'overview'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_overview')
      if (error) throw error
      const r = (data as AdminOverview[])[0]
      return {
        total_users: Number(r.total_users), new_users_7d: Number(r.new_users_7d),
        active_parties: Number(r.active_parties), open_reports: Number(r.open_reports),
      }
    },
  })
}

export function useAdminUsers(query: string, page: number, enabled: boolean, unverified = false) {
  return useQuery({
    queryKey: ['admin', 'users', query, page, unverified],
    enabled,
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_list_users', {
        p_query: query || null, p_limit: ADMIN_PAGE, p_offset: page * ADMIN_PAGE, p_unverified: unverified,
      })
      if (error) throw error
      const rows = (data as AdminUserRow[]).map((r) => ({
        ...r, party_count: Number(r.party_count), owned_party_count: Number(r.owned_party_count), total_count: Number(r.total_count),
      }))
      return { rows, total: rows[0]?.total_count ?? 0 }
    },
  })
}

export function useAdminActions(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'actions'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_list_actions', { p_limit: 20 })
      if (error) throw error
      return data as AdminActionRow[]
    },
  })
}

export function useDeleteUser() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async ({ userId, reason }: { userId: string; reason: string }) => {
      const { data, error } = await supabase.rpc('admin_delete_user', { p_user: userId, p_reason: reason })
      if (error) throw error
      const r = (data as { transferred: number; deleted_parties: number }[])[0]
      return { transferred: Number(r.transferred), deleted: Number(r.deleted_parties) }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })
}

export function useAdminReports(status: ReportStatus | null, page: number) {
  return useQuery({
    queryKey: ['admin', 'reports', status, page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_list_reports', { p_status: status, p_limit: ADMIN_PAGE, p_offset: page * ADMIN_PAGE })
      if (error) throw error
      const rows = (data as AdminReportRow[]).map((r) => ({ ...r, same_target_count: Number(r.same_target_count), total_count: Number(r.total_count) }))
      return { rows, total: rows[0]?.total_count ?? 0 }
    },
  })
}

function useAdminMutation<V>(fn: (v: V) => PromiseLike<{ error: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: V) => { const { error } = await fn(v); if (error) throw error },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin'] }),
  })
}

export const useSetReportStatus = () => useAdminMutation((v: { report: string; status: ReportStatus; note: string }) =>
  supabase.rpc('admin_set_report_status', { p_report: v.report, p_status: v.status, p_note: v.note }))

export const useSetSuspension = () => useAdminMutation((v: { user: string; suspend: boolean; days: number | null; reason: string }) =>
  supabase.rpc('admin_set_suspension', { p_user: v.user, p_suspend: v.suspend, p_days: v.days, p_reason: v.reason }))

export const useHideParty = () => useAdminMutation((v: { party: string; reason: string }) =>
  supabase.rpc('admin_hide_party', { p_party: v.party, p_reason: v.reason }))
