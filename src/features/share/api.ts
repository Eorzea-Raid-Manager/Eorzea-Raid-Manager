import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { SharedRoster } from '@/types/db'

export function useRosterShare(scheduleId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['schedule', scheduleId, 'share'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('roster_shares').select('token, expires_at')
        .eq('schedule_id', scheduleId).is('revoked_at', null).gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }).limit(1).returns<Array<{ token: string; expires_at: string }>>()
      if (error) throw error
      return data[0] ?? null
    },
  })
}

export function useCreateShare(scheduleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (hours: number) => {
      const { data, error } = await supabase.rpc('create_roster_share', { p_schedule: scheduleId, p_hours: hours })
      if (error) throw error
      return data as string
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schedule', scheduleId, 'share'] }),
  })
}

export function useRevokeShare(scheduleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('revoke_roster_share', { p_schedule: scheduleId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schedule', scheduleId, 'share'] }),
  })
}

export function useSharedRoster(token: string) {
  return useQuery({
    queryKey: ['shared-roster', token],
    retry: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_shared_roster', { p_token: token })
      if (error) throw error
      return data as SharedRoster
    },
  })
}
