import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'

const key = ['calendar-token'] as const

export function useCalendarToken() {
  return useQuery({
    queryKey: key,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.rpc('my_calendar_token')
      if (error) throw error
      return data as string
    },
  })
}

export function useRotateCalendarToken() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc('rotate_calendar_token')
      if (error) throw error
      return data as string
    },
    onSuccess: (token) => qc.setQueryData(key, token),
  })
}
