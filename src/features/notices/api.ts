import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { AdminNotice, Notice, NoticeCategory, NoticeListItem } from '@/types/db'

export const NOTICE_PAGE = 20

type ListRow = NoticeListItem & { total_count: number | string }

export function useNotices(page: number) {
  return useQuery({
    queryKey: ['notices', 'list', page],
    placeholderData: keepPreviousData,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_site_notices', { p_limit: NOTICE_PAGE, p_offset: page * NOTICE_PAGE })
      if (error) throw error
      const rows = data as ListRow[]
      return { rows, total: Number(rows[0]?.total_count ?? 0) }
    },
  })
}

export function useNotice(id: string) {
  return useQuery({
    queryKey: ['notices', 'one', id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_site_notice', { p_id: id })
      if (error) throw error
      return ((data as Notice[])[0] ?? null)
    },
  })
}

/** 앱 위쪽 띠에 보여 줄 공지: 맨 앞 공지가 고정된 것일 때만 있습니다. */
export function useBannerNotice() {
  return useQuery({
    queryKey: ['notices', 'banner'],
    staleTime: 5 * 60_000,
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('list_site_notices', { p_limit: 1, p_offset: 0 })
      if (error) throw error
      const first = (data as ListRow[])[0]
      return first?.is_pinned ? first : null
    },
  })
}

export function useAdminNotices(enabled: boolean) {
  return useQuery({
    queryKey: ['admin', 'notices'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('admin_list_site_notices', { p_limit: 100, p_offset: 0 })
      if (error) throw error
      return data as AdminNotice[]
    },
  })
}

export type NoticeInput = { id: string | null; category: NoticeCategory; title: string; body: string; pinned: boolean; published: boolean }

function useNoticeMutation<V>(fn: (v: V) => PromiseLike<{ error: unknown }>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: V) => { const { error } = await fn(v); if (error) throw error },
    onSuccess: () => Promise.all([qc.invalidateQueries({ queryKey: ['notices'] }), qc.invalidateQueries({ queryKey: ['admin', 'notices'] })]),
  })
}

export const useSaveNotice = () => useNoticeMutation((v: NoticeInput) =>
  supabase.rpc('admin_save_site_notice', {
    p_id: v.id, p_category: v.category, p_title: v.title, p_body: v.body, p_pinned: v.pinned, p_published: v.published,
  }))

export const useDeleteNotice = () => useNoticeMutation((id: string) => supabase.rpc('admin_delete_site_notice', { p_id: id }))
