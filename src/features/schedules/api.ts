import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query'
import { supabase } from '@/lib/supabase'
import type {
  Attendance, AttendanceHistory, AttendanceStatus, PartyTemplate, ReadyCheckLog, PartyType, RecurrenceRule, RosterAssignment,
  RosterDraftItem, RosterPosition, Schedule, ScheduleHistoryRow, ScheduleWithParty,
} from '@/types/db'

async function rpc<T = unknown>(fn: string, args?: Record<string, unknown>): Promise<T> {
  const { data, error } = await supabase.rpc(fn, args)
  if (error) throw error
  return data as T
}

export const skeys = {
  list: (partyId: string, from: string, to: string) => ['party', partyId, 'schedules', from, to] as const,
  partyAll: (partyId: string) => ['party', partyId, 'schedules'] as const,
  mine: (userId: string, from: string, to: string) => ['my-schedules', userId, from, to] as const,
  detail: (id: string) => ['schedule', id] as const,
  attendance: (id: string) => ['schedule', id, 'attendance'] as const,
  attHistory: (id: string) => ['schedule', id, 'attendance-history'] as const,
  history: (id: string) => ['schedule', id, 'history'] as const,
  readyCheck: (id: string) => ['schedule', id, 'ready-check'] as const,
  roster: (id: string) => ['schedule', id, 'roster'] as const,
  positions: ['roster-positions'] as const,
  templates: (partyId: string) => ['party', partyId, 'templates'] as const,
  myAttendance: (userId: string, from: string, to: string) => ['my-attendance', userId, from, to] as const,
}

/** 변경 후 일정 관련 쿼리를 모두 다시 불러옵니다. 화면 규모가 작아 단순함을 택했습니다. */
function useAction<TArgs, TResult>(fn: (args: TArgs) => Promise<TResult>, invalidate: (args: TArgs, result: TResult) => QueryKey[]) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: fn,
    onSuccess: async (result, args) => {
      await Promise.all([
        ...invalidate(args, result).map((queryKey) => qc.invalidateQueries({ queryKey })),
        qc.invalidateQueries({ queryKey: ['my-schedules'] }),
        qc.invalidateQueries({ queryKey: ['my-attendance'] }),
      ])
    },
  })
}

// ───────── 조회 ─────────
export function usePartySchedules(partyId: string, from: string, to: string) {
  return useQuery({
    queryKey: skeys.list(partyId, from, to),
    queryFn: async () => {
      const { data, error } = await supabase.from('schedules').select('*')
        .eq('party_id', partyId).gte('start_at', from).lt('start_at', to).order('start_at')
        .returns<Schedule[]>()
      if (error) throw error
      return data
    },
  })
}

/** 내가 속한 모든 공대의 일정 (RLS가 소속 공대로 제한) */
/**
 * 내가 속한 공대의 일정만 가져옵니다.
 * RLS만 믿으면 플랫폼 관리자는 모든 공대의 일정이 보이므로, 내 공대 목록으로 직접 좁혀요.
 */
export function useMySchedules(userId: string, from: string, to: string) {
  return useQuery({
    queryKey: skeys.mine(userId, from, to),
    queryFn: async () => {
      const mine = await supabase.from('party_members').select('party_id').eq('user_id', userId).returns<Array<{ party_id: string }>>()
      if (mine.error) throw mine.error
      const partyIds = mine.data.map((m) => m.party_id)
      if (partyIds.length === 0) return []
      const { data, error } = await supabase.from('schedules').select('*, parties(id, name)')
        .in('party_id', partyIds)
        .gte('start_at', from).lt('start_at', to).order('start_at').returns<ScheduleWithParty[]>()
      if (error) throw error
      return data
    },
  })
}

export function useMyAttendance(userId: string, from: string, to: string) {
  return useQuery({
    queryKey: skeys.myAttendance(userId, from, to),
    queryFn: async () => {
      const { data, error } = await supabase.from('schedule_attendance').select('schedule_id, status')
        .eq('user_id', userId).returns<Array<{ schedule_id: string; status: AttendanceStatus }>>()
      if (error) throw error
      return data
    },
  })
}

export function useSchedule(id: string) {
  return useQuery({
    queryKey: skeys.detail(id),
    queryFn: async () => {
      const { data, error } = await supabase.from('schedules').select('*').eq('id', id).maybeSingle<Schedule>()
      if (error) throw error
      return data
    },
  })
}

export function useAttendance(scheduleId: string) {
  return useQuery({
    queryKey: skeys.attendance(scheduleId),
    queryFn: async () => {
      const { data, error } = await supabase.from('schedule_attendance').select('*').eq('schedule_id', scheduleId).returns<Attendance[]>()
      if (error) throw error
      return data
    },
  })
}

export function useAttendanceHistory(scheduleId: string, enabled: boolean) {
  return useQuery({
    queryKey: skeys.attHistory(scheduleId),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('schedule_attendance_history').select('id, user_id, from_status, to_status, changed_by, changed_at')
        .eq('schedule_id', scheduleId).order('changed_at', { ascending: false }).limit(50).returns<AttendanceHistory[]>()
      if (error) throw error
      return data
    },
  })
}

export function useScheduleHistory(scheduleId: string, enabled: boolean) {
  return useQuery({
    queryKey: skeys.history(scheduleId),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('schedule_history').select('id, actor_id, action, detail, created_at')
        .eq('schedule_id', scheduleId).order('created_at', { ascending: false }).limit(50).returns<ScheduleHistoryRow[]>()
      if (error) throw error
      return data
    },
  })
}

export function useRosterPositions() {
  return useQuery({
    queryKey: skeys.positions,
    staleTime: Infinity,
    queryFn: async () => {
      const { data, error } = await supabase.from('roster_positions').select('*').order('sort_order').returns<RosterPosition[]>()
      if (error) throw error
      return data
    },
  })
}

export function useRoster(scheduleId: string) {
  return useQuery({
    queryKey: skeys.roster(scheduleId),
    queryFn: async () => {
      const { data, error } = await supabase.from('roster_assignments')
        .select('schedule_id, position_code, member_user_id, job_code, is_substitute, substitute_name')
        .eq('schedule_id', scheduleId).returns<RosterAssignment[]>()
      if (error) throw error
      return data
    },
  })
}

export function useTemplates(partyId: string) {
  return useQuery({
    queryKey: skeys.templates(partyId),
    queryFn: async () => {
      const { data, error } = await supabase.from('party_templates').select('*').eq('party_id', partyId).order('created_at', { ascending: false }).returns<PartyTemplate[]>()
      if (error) throw error
      return data
    },
  })
}

// ───────── 일정 변경 ─────────
export type ScheduleInput = {
  title: string
  content_type: PartyType
  start_at: string
  end_at: string
  goal: string
  description: string
  reference_url: string
  attendance_deadline: string | null
}
export type RepeatInput = { rule: RecurrenceRule; weekdays: number[]; until: string | null; deadlineHoursBefore: number | null }

const empty = (v: string) => (v.trim() === '' ? null : v.trim())

export function useCreateSchedule(partyId: string) {
  return useAction(
    ({ input, repeat }: { input: ScheduleInput; repeat: RepeatInput | null }) => rpc<string>('create_schedule', {
      p_party: partyId, p_title: input.title, p_content_type: input.content_type,
      p_start: input.start_at, p_end: input.end_at,
      p_goal: empty(input.goal), p_description: empty(input.description), p_reference_url: empty(input.reference_url),
      p_deadline: repeat ? null : input.attendance_deadline,
      p_repeat_rule: repeat?.rule ?? null,
      p_repeat_weekdays: repeat ? repeat.weekdays : null,
      p_repeat_until: repeat?.until ?? null,
      p_deadline_hours_before: repeat?.deadlineHoursBefore ?? null,
    }),
    () => [skeys.partyAll(partyId)],
  )
}

export function useUpdateSchedule(partyId: string, scheduleId: string) {
  return useAction(
    ({ input, scope }: { input: ScheduleInput; scope: 'THIS' | 'FOLLOWING' }) => rpc('update_schedule', {
      p_schedule: scheduleId, p_title: input.title, p_content_type: input.content_type,
      p_start: input.start_at, p_end: input.end_at,
      p_goal: empty(input.goal), p_description: empty(input.description), p_reference_url: empty(input.reference_url),
      p_deadline: input.attendance_deadline, p_scope: scope,
    }),
    () => [skeys.partyAll(partyId), skeys.detail(scheduleId), skeys.history(scheduleId)],
  )
}

export function useSetCancelled(partyId: string, scheduleId: string) {
  return useAction(
    ({ cancelled, reason }: { cancelled: boolean; reason?: string }) =>
      rpc('set_schedule_cancelled', { p_schedule: scheduleId, p_cancelled: cancelled, p_reason: reason ?? null }),
    () => [skeys.partyAll(partyId), skeys.detail(scheduleId), skeys.history(scheduleId)],
  )
}

export function useDeleteSchedule(partyId: string, scheduleId: string) {
  return useAction(
    (scope: 'THIS' | 'FOLLOWING') => rpc('delete_schedule', { p_schedule: scheduleId, p_scope: scope }),
    () => [skeys.partyAll(partyId)],
  )
}

export function useCopySchedule(partyId: string, scheduleId: string) {
  return useAction(
    ({ start, copyRoster }: { start: string; copyRoster: boolean }) =>
      rpc<string>('copy_schedule', { p_schedule: scheduleId, p_new_start: start, p_copy_roster: copyRoster }),
    () => [skeys.partyAll(partyId)],
  )
}

export function useExtendRecurrence(partyId: string) {
  return useAction((recurrenceId: string) => rpc<number>('extend_recurrence', { p_recurrence: recurrenceId }), () => [skeys.partyAll(partyId)])
}

// ───────── 참석 ─────────
export type AttendanceInput = { status: AttendanceStatus; arrival: string | null; leave: string | null; reason: string }

export function useRespondAttendance(scheduleId: string) {
  return useAction(
    (v: AttendanceInput) => rpc('respond_attendance', {
      p_schedule: scheduleId, p_status: v.status, p_arrival: v.arrival, p_leave: v.leave, p_reason: empty(v.reason),
    }),
    () => [skeys.attendance(scheduleId), skeys.attHistory(scheduleId)],
  )
}

export function useSetMemberAttendance(scheduleId: string) {
  return useAction(
    ({ userId, ...v }: AttendanceInput & { userId: string }) => rpc('set_member_attendance', {
      p_schedule: scheduleId, p_user: userId, p_status: v.status, p_arrival: v.arrival, p_leave: v.leave, p_reason: empty(v.reason),
    }),
    () => [skeys.attendance(scheduleId), skeys.attHistory(scheduleId)],
  )
}

/** 마지막 준비 확인 전송 기록. 참석 관리 권한자만 읽을 수 있습니다. */
export function useReadyCheckLog(scheduleId: string, enabled: boolean) {
  return useQuery({
    queryKey: skeys.readyCheck(scheduleId),
    enabled,
    queryFn: async () => {
      const { data, error } = await supabase.from('ready_check_log').select('sent_at, pending, notified')
        .eq('schedule_id', scheduleId).order('sent_at', { ascending: false }).limit(1).returns<ReadyCheckLog[]>()
      if (error) throw error
      return data[0] ?? null
    },
  })
}

/** 아직 응답하지 않은 공대원에게 준비 확인을 보냅니다. 일정마다 1시간에 한 번만 됩니다. */
export function useSendReadyCheck(scheduleId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async () => {
      const rows = await rpc<{ pending_count: number; notified_count: number }[]>('send_ready_check', { p_schedule: scheduleId })
      return rows[0] ?? { pending_count: 0, notified_count: 0 }
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: skeys.readyCheck(scheduleId) }),
  })
}

export function useCloseAttendance(scheduleId: string) {
  return useAction(
    (closed: boolean) => rpc('close_attendance', { p_schedule: scheduleId, p_closed: closed }),
    () => [skeys.detail(scheduleId), skeys.history(scheduleId)],
  )
}

// ───────── 로스터 ─────────
export function useSaveRoster(scheduleId: string) {
  return useAction(
    (items: RosterDraftItem[]) => rpc('save_roster', { p_schedule: scheduleId, p_items: items }),
    () => [skeys.roster(scheduleId), skeys.history(scheduleId)],
  )
}

export function useCopyRoster(scheduleId: string) {
  return useAction(
    (fromScheduleId: string) => rpc('copy_roster', { p_from: fromScheduleId, p_to: scheduleId }),
    () => [skeys.roster(scheduleId), skeys.history(scheduleId)],
  )
}

export function useSaveTemplate(partyId: string) {
  return useAction(
    ({ name, scheduleId }: { name: string; scheduleId: string }) => rpc<string>('save_template', { p_party: partyId, p_name: name, p_schedule: scheduleId }),
    () => [skeys.templates(partyId)],
  )
}

export function useApplyTemplate(scheduleId: string) {
  return useAction(
    (templateId: string) => rpc('apply_template', { p_template: templateId, p_schedule: scheduleId }),
    () => [skeys.roster(scheduleId), skeys.history(scheduleId)],
  )
}

export function useDeleteTemplate(partyId: string) {
  return useAction((templateId: string) => rpc('delete_template', { p_template: templateId }), () => [skeys.templates(partyId)])
}
