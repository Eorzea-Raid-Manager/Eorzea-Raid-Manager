import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { PartyType, PollAnswer, PollOption, PollVote, SchedulePoll } from '@/types/db'

async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export const pollKeys = {
  list: (partyId: string) => ['party', partyId, 'polls'] as const,
  one: (pollId: string) => ['poll', pollId] as const,
}

export function usePolls(partyId: string) {
  return useQuery({
    queryKey: pollKeys.list(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('schedule_polls').select('*').eq('party_id', partyId)
        .order('created_at', { ascending: false }).limit(50).returns<SchedulePoll[]>()
      if (error) throw error
      return data
    },
  })
}

export type PollDetail = { poll: SchedulePoll; options: PollOption[]; votes: PollVote[] }

export function usePoll(pollId: string) {
  return useQuery({
    queryKey: pollKeys.one(pollId),
    queryFn: async (): Promise<PollDetail | null> => {
      const { data: poll, error } = await supabase.from('schedule_polls').select('*').eq('id', pollId).maybeSingle<SchedulePoll>()
      if (error) throw error
      if (!poll) return null
      const [o, v] = await Promise.all([
        supabase.from('schedule_poll_options').select('*').eq('poll_id', pollId).order('start_at').returns<PollOption[]>(),
        supabase.from('schedule_poll_votes').select('*').eq('poll_id', pollId).returns<PollVote[]>(),
      ])
      if (o.error) throw o.error
      if (v.error) throw v.error
      return { poll, options: o.data, votes: v.data }
    },
  })
}

function usePollAction<T>(partyId: string, pollId: string | null, fn: (a: T) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: pollKeys.list(partyId) }),
      pollId ? qc.invalidateQueries({ queryKey: pollKeys.one(pollId) }) : Promise.resolve(),
      qc.invalidateQueries({ queryKey: ['party', partyId, 'schedules'] }),
    ]),
  })
}

export const useCreatePoll = (partyId: string) =>
  usePollAction(partyId, null, (a: { title: string; note: string; options: { start: string; end: string }[] }) =>
    rpc<string>('create_poll', { p_party: partyId, p_title: a.title, p_note: a.note, p_options: a.options }))

export const useSubmitVotes = (partyId: string, pollId: string) =>
  usePollAction(partyId, pollId, (answers: Record<string, PollAnswer>) => rpc('submit_poll_votes', { p_poll: pollId, p_answers: answers }))

export const useClosePoll = (partyId: string, pollId: string) =>
  usePollAction(partyId, pollId, () => rpc('close_poll', { p_poll: pollId }))

export const useDeletePoll = (partyId: string, pollId: string) =>
  usePollAction(partyId, pollId, () => rpc('delete_poll', { p_poll: pollId }))

export const useConfirmPoll = (partyId: string, pollId: string) =>
  usePollAction(partyId, pollId, (a: { option: string; type: PartyType }) =>
    rpc<string>('confirm_poll', { p_poll: pollId, p_option: a.option, p_content_type: a.type }))
