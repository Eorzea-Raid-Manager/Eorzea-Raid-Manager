import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { RosterDraftItem, SharedRoster } from '@/types/db'

export type ShareInfo = { token: string; expires_at: string; can_edit: boolean }

export function useRosterShare(scheduleId: string, enabled: boolean) {
  return useQuery({
    queryKey: ['schedule', scheduleId, 'share'],
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('roster_shares').select('token, expires_at, can_edit')
        .eq('schedule_id', scheduleId).is('revoked_at', null).gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false }).returns<ShareInfo[]>()
      if (error) throw error
      return { view: data.find((x) => !x.can_edit) ?? null, edit: data.find((x) => x.can_edit) ?? null }
    },
  })
}

export function useCreateShare(scheduleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { hours: number; edit: boolean }) => {
      const { data, error } = await supabase.rpc('create_roster_share', { p_schedule: scheduleId, p_hours: v.hours, p_edit: v.edit })
      if (error) throw error
      return data as string
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['schedule', scheduleId, 'share'] }),
  })
}

export function useRevokeShare(scheduleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (edit: boolean) => {
      const { error } = await supabase.rpc('revoke_roster_share', { p_schedule: scheduleId, p_edit: edit })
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

export function useSaveSharedRoster(token: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (items: RosterDraftItem[]) => {
      const { error } = await supabase.rpc('save_shared_roster', { p_token: token, p_items: items })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['shared-roster', token] }),
  })
}
