import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Button } from '@/components/ui/Button'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { useEffect, useState } from 'react'

/** 끌 수 있는 알림 종류. (가입 신청·승인·거절은 놓치면 곤란해서 항상 받아요.) */
export const MUTABLE_KINDS: Array<{ kind: string; label: string; hint: string }> = [
  { kind: 'SCHEDULE_NEW', label: '새 일정', hint: '공대에 일정이 올라왔을 때' },
  { kind: 'SCHEDULE_CANCELLED', label: '일정 취소', hint: '일정이 취소됐을 때' },
  { kind: 'SCHEDULE_SOON', label: '일정 임박', hint: '시작이 가까워졌을 때' },
  { kind: 'ATTENDANCE_REMINDER', label: '참석 응답 알림', hint: '응답하지 않은 일정이 있을 때' },
  { kind: 'ANNOUNCEMENT', label: '공지', hint: '새 공지가 올라왔을 때' },
  { kind: 'POLL_NEW', label: '일정 투표', hint: '새 투표가 열렸을 때' },
  { kind: 'RAID_CLEAR', label: '레이드 클리어', hint: '공대가 클리어를 기록했을 때' },
]

const key = (userId: string) => ['notification-prefs', userId]

function useMutedKinds(userId: string) {
  return useQuery({
    queryKey: key(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from('notification_prefs').select('muted_kinds').eq('user_id', userId).maybeSingle<{ muted_kinds: string[] }>()
      if (error) throw error
      return data?.muted_kinds ?? []
    },
  })
}

function useSetMuted(userId: string) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: async (kinds: string[]) => {
      const { error } = await supabase.rpc('set_muted_notifications', { p_kinds: kinds })
      if (error) throw error
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: key(userId) }),
  })
}

export function NotificationPrefs({ userId }: { userId: string }) {
  const muted = useMutedKinds(userId)
  const save = useSetMuted(userId)
  const toast = useToast()
  const [off, setOff] = useState<string[]>([])
  useEffect(() => { if (muted.data) setOff(muted.data) }, [muted.data])
  const dirty = muted.data ? [...off].sort().join() !== [...muted.data].sort().join() : false
  const toggle = (kind: string) => setOff((cur) => (cur.includes(kind) ? cur.filter((k) => k !== kind) : [...cur, kind]))

  return (
    <section aria-labelledby="notif-title" className="border-t border-elevated pt-8">
      <h2 id="notif-title" className="text-lg font-bold">알림 설정</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">끈 종류는 앱 안 알림으로 받지 않아요. 가입 신청·승인·거절 알림은 항상 받아요. 디스코드 알림은 공대 설정에서 따로 정해요.</p>
      {muted.isLoading ? <p className="mt-4 text-sm text-muted">불러오는 중…</p> : muted.isError ? (
        <p role="alert" className="mt-4 text-sm text-danger">알림 설정을 불러오지 못했어요.</p>
      ) : (
        <>
          <ul className="mt-4 divide-y divide-elevated border-y border-elevated">
            {MUTABLE_KINDS.map((k) => (
              <li key={k.kind}>
                <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 py-2">
                  <span><span className="block text-sm font-medium">{k.label}</span><span className="block text-xs text-muted">{k.hint}</span></span>
                  <input type="checkbox" className="size-5 accent-gold" checked={!off.includes(k.kind)} onChange={() => toggle(k.kind)} aria-label={`${k.label} 알림 받기`} />
                </label>
              </li>
            ))}
          </ul>
          <div className="mt-4">
            <Button disabled={!dirty} loading={save.isPending} onClick={async () => {
              try { await save.mutateAsync(off); toast.success('알림 설정을 저장했어요.') } catch (e) { toast.error(toUserMessage(e)) }
            }}>저장</Button>
          </div>
        </>
      )}
    </section>
  )
}
