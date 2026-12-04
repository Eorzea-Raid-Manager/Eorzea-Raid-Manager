import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { PublicParty } from '@/types/db'

export type SearchFilter = { jobs: string[]; slots: string[]; openOnly: boolean }

export function useSearchParties(f: SearchFilter) {
  return useQuery({
    queryKey: ['discover', f.jobs, f.slots, f.openOnly],
    staleTime: 60_000,
    retry: false,
    refetchOnWindowFocus: false,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('search_public_parties', {
        p_jobs: f.jobs, p_slots: f.slots, p_open_only: f.openOnly, p_limit: 30, p_offset: 0,
      })
      if (error) throw error
      return data as PublicParty[]
    },
  })
}

export function useRequestJoinPublic() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (v: { party: string; message: string }) => {
      const { error } = await supabase.rpc('request_join_public', { p_party: v.party, p_message: v.message })
      if (error) throw error
    },
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: ['discover'] }),
      qc.invalidateQueries({ queryKey: ['my-pending-requests'] }),
    ]),
  })
}
