import { useMutation } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { ReportReason, ReportTarget } from '@/types/db'

export function useSubmitReport() {
  return useMutation({
    mutationFn: async (v: { type: ReportTarget; target: string; reason: ReportReason; detail: string }) => {
      const { error } = await supabase.rpc('submit_report', {
        p_type: v.type, p_target: v.target, p_reason: v.reason, p_detail: v.detail,
      })
      if (error) throw error
    },
  })
}
