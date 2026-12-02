import { useInfiniteQuery } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { AuditLogRow } from '@/types/db'

const PAGE = 30

export function useAuditLogs(partyId: string) {
  return useInfiniteQuery({
    queryKey: ['party', partyId, 'audit'],
    initialPageParam: null as string | null,
    queryFn: async ({ pageParam }) => {
      const { data, error } = await supabase.rpc('list_audit_logs', { p_party: partyId, p_limit: PAGE, p_before: pageParam })
      if (error) throw error
      return data as AuditLogRow[]
    },
    getNextPageParam: (last) => (last.length < PAGE ? undefined : String(last[last.length - 1].id)),
  })
}
