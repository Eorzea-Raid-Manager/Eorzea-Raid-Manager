import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { DeliveryRow, DiscordStatus } from '@/types/db'

const k = {
  status: (p: string) => ['party', p, 'discord-status'] as const,
  deliveries: (p: string) => ['party', p, 'deliveries'] as const,
}

export function useDiscordStatus(partyId: string) {
  return useQuery({
    queryKey: k.status(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.rpc('get_discord_status', { p_party: partyId })
      if (error) throw error
      return (data as DiscordStatus[])[0]
    },
  })
}

export function useDeliveries(partyId: string) {
  return useQuery({
    queryKey: k.deliveries(partyId),
    refetchInterval: 30_000,
    queryFn: async () => {
      const { data, error } = await supabase.from('notification_deliveries')
        .select('id, kind, content, status, attempts, last_error, created_at, sent_at').eq('party_id', partyId)
        .order('created_at', { ascending: false }).limit(30).returns<DeliveryRow[]>()
      if (error) throw error
      return data
    },
  })
}

export function useSaveDiscord(partyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { webhook: string; enabled: boolean }) => {
      const { error } = await supabase.rpc('save_discord_integration', { p_party: partyId, p_webhook: v.webhook, p_enabled: v.enabled })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: k.status(partyId) }),
  })
}

export function useDeleteDiscord(partyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { error } = await supabase.rpc('delete_discord_integration', { p_party: partyId })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: k.status(partyId) }),
  })
}

export function useRetryDelivery(partyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('retry_delivery', { p_id: id })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: k.deliveries(partyId) }),
  })
}
