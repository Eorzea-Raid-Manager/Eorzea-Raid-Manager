import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { AppNotification } from '@/types/db'

const POLL_MS = 60_000
const key = { list: ['notifications'] as const, unread: ['notifications', 'unread'] as const }

export function useNotifications() {
  return useQuery({
    queryKey: key.list,
    refetchInterval: POLL_MS,
    queryFn: async () => {
      const { data, error } = await supabase.from('notifications').select('*')
        .order('created_at', { ascending: false }).limit(50).returns<AppNotification[]>()
      if (error) throw error
      return data
    },
  })
}

/** 안 읽은 알림 개수. 오류가 나도 화면 전체를 막지 않도록 0으로 둡니다. */
export function useUnreadCount() {
  return useQuery({
    queryKey: key.unread,
    refetchInterval: POLL_MS,
    queryFn: async () => {
      const { count, error } = await supabase.from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
      if (error) throw error
      return count ?? 0
    },
  })
}

export function useMarkRead() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string | null) => {
      const { error } = id ? await supabase.rpc('mark_notification_read', { p_id: id }) : await supabase.rpc('mark_all_notifications_read')
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key.list }),
  })
}
