import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type { Announcement, AttemptResult, PartyStats, PartyType, RaidAttempt, RaidProgress, RaidStatus } from '@/types/db'

async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export const rkeys = {
  progress: (partyId: string) => ['party', partyId, 'raid-progress'] as const,
  attempts: (partyId: string) => ['party', partyId, 'raid-attempts'] as const,
  announcements: (partyId: string) => ['party', partyId, 'announcements'] as const,
  stats: (partyId: string, from: string, to: string) => ['party', partyId, 'stats', from, to] as const,
}

function useRaidAction<T>(partyId: string, fn: (a: T) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: () => Promise.all([
      qc.invalidateQueries({ queryKey: rkeys.progress(partyId) }),
      qc.invalidateQueries({ queryKey: rkeys.attempts(partyId) }),
      qc.invalidateQueries({ queryKey: ['party', partyId, 'stats'] }),
    ]),
  })
}

export function useRaidProgress(partyId: string) {
  return useQuery({
    queryKey: rkeys.progress(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('raid_progress').select('*').eq('party_id', partyId)
        .order('updated_at', { ascending: false }).returns<RaidProgress[]>()
      if (error) throw error
      return data
    },
  })
}

export function useRaidAttempts(partyId: string) {
  return useQuery({
    queryKey: rkeys.attempts(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('raid_attempts').select('*').eq('party_id', partyId)
        .order('attempted_at', { ascending: false }).limit(300).returns<RaidAttempt[]>()
      if (error) throw error
      return data
    },
  })
}

export type RaidInput = {
  id: string | null
  contentType: PartyType
  raidName: string
  floor: number | null
  current: string
  target: string
  status: RaidStatus
  video: string
  material: string
}

export function useSaveRaid(partyId: string) {
  return useRaidAction<RaidInput>(partyId, (v) => rpc('save_raid_progress', {
    p_party: partyId, p_id: v.id, p_content_type: v.contentType, p_raid_name: v.raidName, p_floor: v.floor,
    p_current: v.current, p_target: v.target, p_status: v.status, p_video: v.video, p_material: v.material,
  }))
}

export function useDeleteRaid(partyId: string) {
  return useRaidAction<string>(partyId, (id) => rpc('delete_raid_progress', { p_id: id }))
}

export function useSaveRaidNotes(partyId: string) {
  return useRaidAction<{ id: string; notes: string }>(partyId, (v) => rpc('save_raid_notes', { p_id: v.id, p_notes: v.notes }))
}

export function useRecordAttempt(partyId: string) {
  return useRaidAction<{ progress: string; result: AttemptResult; note: string }>(partyId, (v) =>
    rpc('record_attempt', { p_progress: v.progress, p_result: v.result, p_note: v.note }))
}

export function useDeleteAttempt(partyId: string) {
  return useRaidAction<string>(partyId, (id) => rpc('delete_attempt', { p_id: id }))
}

// ───────── 공지 ─────────
export function useAnnouncements(partyId: string) {
  return useQuery({
    queryKey: rkeys.announcements(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('announcements').select('*').eq('party_id', partyId).is('deleted_at', null)
        .order('is_pinned', { ascending: false }).order('created_at', { ascending: false }).returns<Announcement[]>()
      if (error) throw error
      return data
    },
  })
}

function useAnnounceAction<T>(partyId: string, fn: (a: T) => Promise<unknown>) {
  const qc = useQueryClient()
  return useMutation({ mutationFn: fn, onSuccess: () => qc.invalidateQueries({ queryKey: rkeys.announcements(partyId) }) })
}

export function useSaveAnnouncement(partyId: string) {
  return useAnnounceAction<{ id: string | null; title: string; body: string; pinned: boolean }>(partyId, (v) =>
    rpc('save_announcement', { p_party: partyId, p_id: v.id, p_title: v.title, p_body: v.body, p_pinned: v.pinned }))
}
export function usePinAnnouncement(partyId: string) {
  return useAnnounceAction<{ id: string; pinned: boolean }>(partyId, (v) => rpc('set_announcement_pinned', { p_id: v.id, p_pinned: v.pinned }))
}
export function useDeleteAnnouncement(partyId: string) {
  return useAnnounceAction<string>(partyId, (id) => rpc('delete_announcement', { p_id: id }))
}

// ───────── 통계 ─────────
export function usePartyStats(partyId: string, from: string, to: string) {
  return useQuery({
    queryKey: rkeys.stats(partyId, from, to),
    queryFn: () => rpc<PartyStats>('party_stats', { p_party: partyId, p_from: from, p_to: to }),
  })
}
