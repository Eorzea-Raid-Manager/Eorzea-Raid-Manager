import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { DISCORD_SERVER_INVITE, ENABLE_DISCORD_DM } from '@/lib/config'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'

type Link = { discord_user_id: string; verified_at: string | null; enabled: boolean; last_error: string | null }
const key = (userId: string) => ['discord-link', userId]

function useLink(userId: string) {
  return useQuery({
    queryKey: key(userId),
    queryFn: async () => {
      const { data, error } = await supabase.from('discord_links').select('discord_user_id, verified_at, enabled, last_error')
        .eq('user_id', userId).maybeSingle<Link>()
      if (error) throw error
      return data
    },
  })
}

function useLinkActions(userId: string) {
  const qc = useQueryClient()
  const refresh = () => qc.invalidateQueries({ queryKey: key(userId) })
  const call = (fn: string, args?: Record<string, unknown>) => async () => {
    const { data, error } = await supabase.rpc(fn, args)
    if (error) throw error
    return data
  }
  return {
    request: useMutation({ mutationFn: async (id: string) => call('request_discord_link', { p_discord_id: id })(), onSuccess: refresh }),
    confirm: useMutation({ mutationFn: async (code: string) => (await call('confirm_discord_link', { p_code: code })()) as boolean, onSuccess: refresh }),
    setEnabled: useMutation({ mutationFn: async (on: boolean) => call('set_discord_dm_enabled', { p_enabled: on })(), onSuccess: refresh }),
    unlink: useMutation({ mutationFn: async () => call('unlink_discord')(), onSuccess: refresh }),
  }
}

/** 디스코드 개인 알림(DM) 연동. 봇 설정을 마친 배포에서만 보입니다. */
export function DiscordDmSettings({ userId }: { userId: string }) {
  if (!ENABLE_DISCORD_DM) return null
  return <Inner userId={userId} />
}

function Inner({ userId }: { userId: string }) {
  const toast = useToast()
  const link = useLink(userId)
  const act = useLinkActions(userId)
  const [id, setId] = useState('')
  const [code, setCode] = useState('')
  const [editingId, setEditingId] = useState(false)
  const [confirmUnlink, setConfirmUnlink] = useState(false)

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok) } catch (e) { toast.error(toUserMessage(e)) }
  }
  const onConfirm = async () => {
    try {
      const good = await act.confirm.mutateAsync(code.trim())
      if (good) { toast.success('디스코드 알림을 연동했어요.'); setCode('') } else toast.error('코드가 맞지 않거나 만료됐어요. 코드를 다시 받아 주세요.')
    } catch (e) { toast.error(toUserMessage(e)) }
  }

  const verified = !!link.data?.verified_at
  const pendingCode = !!link.data && !verified && !editingId

  return (
    <section aria-labelledby="dm-title" className="border-t border-elevated pt-8">
      <h2 id="dm-title" className="text-lg font-bold">디스코드 개인 알림</h2>
      <p className="mt-2 text-sm leading-relaxed text-muted">
        앱에서 받는 알림을 디스코드 DM으로도 받아요. 알림 설정에서 끈 종류는 DM으로도 오지 않아요.
        봇이 DM을 보내려면 봇이 있는 디스코드 서버에 들어와 있어야 해요.
        {DISCORD_SERVER_INVITE && <> <a href={DISCORD_SERVER_INVITE} target="_blank" rel="noreferrer" className="text-gold underline underline-offset-4">서버 들어가기</a></>}
      </p>

      {link.isLoading ? <p className="mt-4 text-sm text-muted">불러오는 중…</p> : link.isError ? (
        <p role="alert" className="mt-4 text-sm text-danger">연동 상태를 불러오지 못했어요.</p>
      ) : verified ? (
        <div className="mt-4 flex flex-col gap-3">
          <p className="text-sm">연동됨 · <span className="tabular-nums text-muted">ID {link.data!.discord_user_id}</span></p>
          {link.data!.last_error && <p role="alert" className="text-sm text-danger">{link.data!.last_error}</p>}
          <label className="flex min-h-11 cursor-pointer items-center justify-between gap-4 border-y border-elevated py-2">
            <span className="text-sm font-medium">DM으로 알림 받기</span>
            <input type="checkbox" className="size-5 accent-gold" checked={link.data!.enabled} disabled={act.setEnabled.isPending}
              onChange={(e) => run(() => act.setEnabled.mutateAsync(e.target.checked))} aria-label="디스코드 DM 알림 받기" />
          </label>
          <div><Button variant="secondary" size="sm" onClick={() => setConfirmUnlink(true)}>연동 해제</Button></div>
        </div>
      ) : pendingCode ? (
        <div className="mt-4 flex max-w-sm flex-col gap-3">
          <p className="text-sm leading-relaxed text-muted">디스코드로 6자리 코드를 보냈어요. 1분 안에 오지 않으면 ID와 DM 허용 설정을 확인해 주세요. 코드는 10분 동안 유효해요.</p>
          <TextInput label="연동 코드" inputMode="numeric" maxLength={6} autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
          <div className="flex gap-2">
            <Button disabled={code.length !== 6} loading={act.confirm.isPending} onClick={onConfirm}>연동하기</Button>
            <Button variant="secondary" onClick={() => { setEditingId(true); setId(link.data!.discord_user_id) }}>ID 다시 입력</Button>
          </div>
        </div>
      ) : (
        <form className="mt-4 flex max-w-sm flex-col gap-3" onSubmit={(e) => { e.preventDefault(); run(async () => { await act.request.mutateAsync(id.trim()); setEditingId(false); setCode('') }, '코드를 디스코드로 보냈어요.') }}>
          <TextInput label="디스코드 사용자 ID" inputMode="numeric" value={id} onChange={(e) => setId(e.target.value.replace(/\D/g, ''))} maxLength={20}
            hint="디스코드 설정 → 고급 → 개발자 모드를 켠 뒤, 내 프로필을 우클릭해 '사용자 ID 복사'를 누르세요." />
          <div><Button type="submit" disabled={id.length < 17} loading={act.request.isPending}>코드 받기</Button></div>
        </form>
      )}

      <ConfirmDialog open={confirmUnlink} title="디스코드 연동을 해제할까요?" confirmLabel="해제" danger loading={act.unlink.isPending}
        onCancel={() => setConfirmUnlink(false)}
        onConfirm={() => run(async () => { await act.unlink.mutateAsync(); setConfirmUnlink(false); setId('') }, '연동을 해제했어요.')}>
        해제하면 입력한 디스코드 ID가 지워지고 DM 알림이 멈춰요.
      </ConfirmDialog>
    </section>
  )
}
