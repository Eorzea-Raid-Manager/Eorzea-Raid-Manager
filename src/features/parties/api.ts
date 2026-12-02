import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type {
  FeatureKey, InvitePreview, Job, JoinRequest, Party, PartyInvite, PartyMember, PartyRole, TimeSlot,
} from '@/types/db'
import type { PartyFormValues } from './schemas'
import type { PermissionMap } from '@/lib/permissions'

// ───────── 공통 ─────────
async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export const keys = {
  jobs: ['jobs'] as const,
  slots: ['time-slots'] as const,
  parties: (uid: string) => ['parties', uid] as const,
  pendingRequests: (uid: string) => ['my-pending-requests', uid] as const,
  party: (id: string) => ['party', id] as const,
  members: (id: string) => ['party', id, 'members'] as const,
  permissions: (id: string) => ['party', id, 'permissions'] as const,
  invites: (id: string) => ['party', id, 'invites'] as const,
  requests: (id: string) => ['party', id, 'join-requests'] as const,
  preview: (token: string) => ['invite-preview', token] as const,
}

/** 변경 후 다시 불러올 쿼리를 한곳에서 정리합니다. */
function useAction<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>, invalidate: (args: TArgs, result: TResult) => QueryKey[]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result, args) => {
      await Promise.all(invalidate(args, result).map((queryKey) => qc.invalidateQueries({ queryKey })))
    },
  })
}

// ───────── 참조 데이터 ─────────
export function useJobs() {
  return useQuery({
    queryKey: keys.jobs,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('jobs').select('*').eq('is_active', true).order('sort_order').returns<Job[]>()
      if (error) throw error
      return data
    },
  })
}

export function useTimeSlots() {
  return useQuery({
    queryKey: keys.slots,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('time_slots').select('*').order('sort_order').returns<TimeSlot[]>()
      if (error) throw error
      return data
    },
  })
}

// ───────── 내 공대 ─────────
export type MyParty = { party: Party; memberCount: number; myRole: PartyRole }

export function useMyParties(userId: string) {
  return useQuery({
    queryKey: keys.parties(userId),
    queryFn: async (): Promise<MyParty[]> => {
      type Row = Party & { party_members: { user_id: string; role: PartyRole }[] }
      const { data, error } = await supabase
        .from('parties')
        .select('*, party_members(user_id, role)')
        .order('created_at', { ascending: false })
        .returns<Row[]>()
      if (error) throw error
      return data.flatMap(({ party_members, ...party }) => {
        const mine = party_members.find((m) => m.user_id === userId)
        return mine ? [{ party, memberCount: party_members.length, myRole: mine.role }] : []
      })
    },
  })
}

export function useMyPendingRequestCount(userId: string) {
  return useQuery({
    queryKey: keys.pendingRequests(userId),
    queryFn: async () => {
      const { count, error } = await supabase
        .from('party_join_requests')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('status', 'PENDING')
      if (error) throw error
      return count ?? 0
    },
  })
}

export function useCreateParty(userId: string) {
  return useAction(
    (v: PartyFormValues) => rpc<string>('create_party', {
      p_name: v.name,
      p_intro: v.intro || null,
      p_type: v.type,
      p_max_members: v.max_members,
      p_is_public: v.is_public,
      p_discord_invite_url: v.discord_invite_url || null,
      p_recruiting_jobs: v.recruiting_jobs,
      p_active_slots: v.active_slots,
      p_regular_schedule_note: v.regular_schedule_note || null,
    }),
    () => [keys.parties(userId)],
  )
}

// ───────── 공대 상세 ─────────
export function useParty(partyId: string) {
  return useQuery({
    queryKey: keys.party(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('parties').select('*').eq('id', partyId).maybeSingle<Party>()
      if (error) throw error
      return data
    },
  })
}

export function useMembers(partyId: string) {
  return useQuery({
    queryKey: keys.members(partyId),
    queryFn: async () => {
      const { data, error } = await supabase
        .from('party_members')
        .select('*, profiles(nickname, avatar_path, character_name)')
        .eq('party_id', partyId)
        .order('joined_at')
        .returns<PartyMember[]>()
      if (error) throw error
      return data
    },
  })
}

export function usePermissions(partyId: string) {
  return useQuery({
    queryKey: keys.permissions(partyId),
    queryFn: async (): Promise<PermissionMap> => {
      const { data, error } = await supabase
        .from('party_permissions')
        .select('feature_key, granted')
        .eq('party_id', partyId)
        .returns<{ feature_key: FeatureKey; granted: boolean }[]>()
      if (error) throw error
      return Object.fromEntries(data.map((p) => [p.feature_key, p.granted]))
    },
  })
}

export function useInvites(partyId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.invites(partyId),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('party_invites')
        .select('id, party_id, token, expires_at, max_uses, used_count, revoked_at, created_at')
        .eq('party_id', partyId)
        .order('created_at', { ascending: false })
        .limit(20)
        .returns<PartyInvite[]>()
      if (error) throw error
      return data
    },
  })
}

export function useJoinRequests(partyId: string, enabled: boolean) {
  return useQuery({
    queryKey: keys.requests(partyId),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('party_join_requests')
        .select('id, party_id, user_id, status, message, created_at, applicant:profiles!user_id(nickname, character_name, main_job)')
        .eq('party_id', partyId)
        .eq('status', 'PENDING')
        .order('created_at')
        .returns<JoinRequest[]>()
      if (error) throw error
      return data
    },
  })
}

// ───────── 변경 작업 ─────────
export function useUpdateParty(partyId: string, userId: string) {
  return useAction(
    async (v: PartyFormValues) => {
      const { error } = await supabase.from('parties').update({
        name: v.name,
        intro: v.intro || null,
        type: v.type,
        max_members: v.max_members,
        recruit_status: v.recruit_status,
        is_public: v.is_public,
        discord_invite_url: v.discord_invite_url || null,
        recruiting_jobs: v.recruiting_jobs,
        active_slots: v.active_slots,
        regular_schedule_note: v.regular_schedule_note || null,
      }).eq('id', partyId)
      if (error) throw error
    },
    () => [keys.party(partyId), keys.parties(userId)],
  )
}

export function useUpdateMyJobs(partyId: string, userId: string) {
  return useAction(
    async (v: { main_job: string | null; sub_job: string | null }) => {
      const { error } = await supabase.from('party_members').update(v).eq('party_id', partyId).eq('user_id', userId)
      if (error) throw error
    },
    () => [keys.members(partyId)],
  )
}

export function useCreateInvite(partyId: string) {
  return useAction(
    (v: { expires_hours: number; max_uses: number | null }) =>
      rpc('create_invite', { p_party: partyId, p_expires_hours: v.expires_hours, p_max_uses: v.max_uses }),
    () => [keys.invites(partyId)],
  )
}

export function useRevokeInvite(partyId: string) {
  return useAction((inviteId: string) => rpc('revoke_invite', { p_invite: inviteId }), () => [keys.invites(partyId)])
}

export function useDecideRequest(partyId: string) {
  return useAction(
    (v: { requestId: string; approve: boolean }) => rpc('decide_join_request', { p_request: v.requestId, p_approve: v.approve }),
    () => [keys.requests(partyId), keys.members(partyId)],
  )
}

export function useRemoveMember(partyId: string) {
  return useAction((userId: string) => rpc('remove_member', { p_party: partyId, p_user: userId }), () => [keys.members(partyId)])
}

export function useSetMemberRole(partyId: string) {
  return useAction(
    (v: { userId: string; role: PartyRole }) => rpc('set_member_role', { p_party: partyId, p_user: v.userId, p_role: v.role }),
    () => [keys.members(partyId)],
  )
}

export function useTransferOwnership(partyId: string, userId: string) {
  return useAction(
    (newOwner: string) => rpc('transfer_ownership', { p_party: partyId, p_new_owner: newOwner }),
    () => [keys.members(partyId), keys.parties(userId)],
  )
}

export function useSetPermissions(partyId: string) {
  return useAction(
    (perms: Record<string, boolean>) => rpc('set_sub_leader_permissions', { p_party: partyId, p_permissions: perms }),
    () => [keys.permissions(partyId)],
  )
}

export function useLeaveParty(partyId: string, userId: string) {
  return useAction(() => rpc('leave_party', { p_party: partyId }), () => [keys.parties(userId), keys.party(partyId)])
}

export function useArchiveParty(partyId: string, userId: string) {
  return useAction(() => rpc('archive_party', { p_party: partyId }), () => [keys.parties(userId), keys.party(partyId)])
}

export function useUnarchiveParty(partyId: string, userId: string) {
  return useAction(() => rpc('unarchive_party', { p_party: partyId }), () => [keys.parties(userId), keys.party(partyId)])
}

export function useRequestPartyDeletion(partyId: string, userId: string) {
  return useAction((confirm: string) => rpc<string>('request_party_deletion', { p_party: partyId, p_confirm: confirm }), () => [keys.parties(userId), keys.party(partyId)])
}

export function useCancelPartyDeletion(partyId: string, userId: string) {
  return useAction(() => rpc('cancel_party_deletion', { p_party: partyId }), () => [keys.parties(userId), keys.party(partyId)])
}

// ───────── 초대 링크로 가입 ─────────
export function useInvitePreview(token: string) {
  return useQuery({
    queryKey: keys.preview(token),
    retry: false,
    queryFn: async () => {
      const rows = await rpc<InvitePreview[]>('preview_invite', { p_token: token })
      return rows[0] ?? null
    },
  })
}

export function useRequestJoin(userId: string) {
  return useAction(
    (v: { token: string; message: string }) => rpc<string>('request_join', { p_token: v.token, p_message: v.message || null }),
    () => [keys.pendingRequests(userId)],
  )
}
