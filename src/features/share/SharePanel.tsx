import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { formatSeoul } from '@/lib/time'
import { useCreateShare, useRevokeShare, useRosterShare, type ShareInfo } from './api'

/** 로스터 공유 링크: 로그인 없이 보는 읽기 전용 링크와, 로그인한 사람이 바꿀 수 있는 편집 링크 */
export function SharePanel({ scheduleId }: { scheduleId: string }) {
  const [open, setOpen] = useState(false)
  const share = useRosterShare(scheduleId, open)

  return (
    <div className="border-t border-elevated pt-5">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 cursor-pointer text-sm font-bold hover:text-gold">
        공유 링크 {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="mt-2 flex max-w-xl flex-col gap-6">
          <LinkBox scheduleId={scheduleId} edit={false} info={share.data?.view ?? null} title="읽기 전용 링크"
            description="링크를 아는 사람은 로그인 없이 이 일정의 편성(닉네임·직업)만 볼 수 있어요. 이메일·연락처는 보이지 않고, 기간이 지나면 닫혀요." />
          <LinkBox scheduleId={scheduleId} edit info={share.data?.edit ?? null} title="편집 링크"
            description="로그인한 사람이면 공대원이 아니어도 이 일정의 편성을 바꿀 수 있어요. 링크를 받은 사람에게만 보내 주세요. 누가 바꿨는지는 일정 변경 이력에 남아요." />
        </div>
      )}
    </div>
  )
}

function LinkBox({ scheduleId, edit, info, title, description }: { scheduleId: string; edit: boolean; info: ShareInfo | null; title: string; description: string }) {
  const toast = useToast()
  const [hours, setHours] = useState(edit ? '24' : '168')
  const create = useCreateShare(scheduleId)
  const revoke = useRevokeShare(scheduleId)
  const url = info ? `${window.location.origin}/s/${info.token}` : ''

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok) } catch (e) { toast.error(toUserMessage(e)) }
  }
  const copy = () => run(async () => {
    try { await navigator.clipboard.writeText(url) } catch { throw new Error('복사하지 못했어요. 주소를 직접 선택해 복사해 주세요.') }
  }, '링크를 복사했어요.')

  return (
    <section className="flex flex-col gap-3" aria-label={title}>
      <h3 className="text-sm font-bold">{title}</h3>
      <p className="text-sm leading-relaxed text-muted">{description}</p>
      {info ? (
        <>
          <input readOnly value={url} aria-label={title} onFocus={(e) => e.currentTarget.select()} className="min-h-11 w-full border border-elevated bg-surface px-3 text-sm" />
          <p className="text-xs text-muted">{formatSeoul(info.expires_at, 'M/d HH:mm')}까지 열려 있어요.</p>
          <div className="flex gap-2">
            <Button size="sm" onClick={copy}>링크 복사</Button>
            <Button size="sm" variant="danger" loading={revoke.isPending} onClick={() => run(() => revoke.mutateAsync(edit), '링크를 닫았어요.')}>링크 닫기</Button>
          </div>
        </>
      ) : (
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-40">
            <SelectInput label="열어 둘 기간" value={hours} onChange={(e) => setHours(e.target.value)}>
              <option value="1">1시간</option><option value="24">1일</option><option value="72">3일</option><option value="168">7일</option><option value="720">30일</option>
            </SelectInput>
          </div>
          <Button size="sm" loading={create.isPending} onClick={() => run(() => create.mutateAsync({ hours: Number(hours), edit }))}>링크 만들기</Button>
        </div>
      )}
    </section>
  )
}
