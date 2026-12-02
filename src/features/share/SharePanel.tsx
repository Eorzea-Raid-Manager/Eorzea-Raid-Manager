import { useState } from 'react'
import { Button } from '@/components/ui/Button'
import { SelectInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { formatSeoul } from '@/lib/time'
import { useCreateShare, useRevokeShare, useRosterShare } from './api'

/** 로그인 없이 볼 수 있는 읽기 전용 로스터 링크 */
export function SharePanel({ scheduleId }: { scheduleId: string }) {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [hours, setHours] = useState('168')
  const share = useRosterShare(scheduleId, open)
  const create = useCreateShare(scheduleId)
  const revoke = useRevokeShare(scheduleId)
  const url = share.data ? `${window.location.origin}/s/${share.data.token}` : ''

  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.success(ok) } catch (e) { toast.error(toUserMessage(e)) }
  }
  const copy = () => run(async () => {
    try { await navigator.clipboard.writeText(url) } catch { throw new Error('복사하지 못했어요. 주소를 직접 선택해 복사해 주세요.') }
  }, '링크를 복사했어요.')

  return (
    <div className="border-t border-elevated pt-5">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 cursor-pointer text-sm font-bold hover:text-gold">
        읽기 전용 공유 링크 {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="mt-2 flex max-w-xl flex-col gap-3">
          <p className="text-sm leading-relaxed text-muted">링크를 아는 사람은 로그인 없이 이 일정의 편성(닉네임·직업)만 볼 수 있어요. 이메일·연락처는 보이지 않고, 기간이 지나면 닫혀요.</p>
          {share.data ? (
            <>
              <input readOnly value={url} aria-label="공유 링크" onFocus={(e) => e.currentTarget.select()}
                className="min-h-11 w-full border border-elevated bg-surface px-3 text-sm" />
              <p className="text-xs text-muted">{formatSeoul(share.data.expires_at, 'M/d HH:mm')}까지 열려 있어요.</p>
              <div className="flex gap-2">
                <Button size="sm" onClick={copy}>링크 복사</Button>
                <Button size="sm" variant="danger" loading={revoke.isPending} onClick={() => run(() => revoke.mutateAsync(), '링크를 닫았어요.')}>링크 닫기</Button>
              </div>
            </>
          ) : (
            <div className="flex flex-wrap items-end gap-3">
              <div className="w-40">
                <SelectInput label="열어 둘 기간" value={hours} onChange={(e) => setHours(e.target.value)}>
                  <option value="24">1일</option><option value="72">3일</option><option value="168">7일</option><option value="720">30일</option>
                </SelectInput>
              </div>
              <Button size="sm" loading={create.isPending} onClick={() => run(() => create.mutateAsync(Number(hours)))}>링크 만들기</Button>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
