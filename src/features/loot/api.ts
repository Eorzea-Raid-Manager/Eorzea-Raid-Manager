import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { LootRecord, LootSlot, LootVia } from '@/types/db'

const key = (partyId: string) => ['party', partyId, 'loot'] as const

export function useLoot(partyId: string) {
  return useQuery({
    queryKey: key(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('loot_records').select('*').eq('party_id', partyId)
        .order('obtained_on', { ascending: false }).order('created_at', { ascending: false }).limit(500).returns<LootRecord[]>()
      if (error) throw error
      return data
    },
  })
}

export type LootInput = {
  id: string | null; progress: string | null; floor: number | null; item: string; slot: LootSlot
  recipient: string; date: string; note: string; via: LootVia; job: string | null; icon: number | null
}

export function useSaveLoot(partyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: LootInput) => {
      const { error } = await supabase.rpc('save_loot', {
        p_party: partyId, p_id: v.id, p_progress: v.progress, p_floor: v.floor, p_item: v.item, p_slot: v.slot,
        p_recipient: v.recipient, p_date: v.date, p_note: v.note || null, p_via: v.via, p_job: v.job, p_icon: v.icon,
      })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key(partyId) }),
  })
}

export function useDeleteLoot(partyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc('delete_loot', { p_id: id })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key(partyId) }),
  })
}

export function useSetLootDelivered(partyId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { id: string; delivered: boolean }) => {
      const { error } = await supabase.rpc('set_loot_delivered', { p_id: v.id, p_delivered: v.delivered })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key(partyId) }),
  })
}
