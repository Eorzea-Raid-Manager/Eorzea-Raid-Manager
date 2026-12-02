import { useState } from 'react'
import { ErrorNotice } from '@/components/common/States'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { useCalendarToken, useRotateCalendarToken } from './api'

/** 구글·애플 캘린더에 주소 한 번만 등록하면 일정이 자동으로 따라오게 합니다. */
export function CalendarSubscribe() {
  const toast = useToast()
  const [open, setOpen] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const token = useCalendarToken()
  const rotate = useRotateCalendarToken()
  const url = token.data ? `${window.location.origin}/cal/${token.data}.ics` : ''

  const copy = async () => {
    try { await navigator.clipboard.writeText(url); toast.success('주소를 복사했어요.') }
    catch { toast.error('복사하지 못했어요. 주소를 직접 선택해 복사해 주세요.') }
  }

  return (
    <section aria-labelledby="cal-sub" className="border-t border-elevated pt-6">
      <button id="cal-sub" type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="min-h-11 cursor-pointer text-sm font-bold hover:text-gold">
        내 캘린더 앱에 구독하기 {open ? '▴' : '▾'}
      </button>
      {open && (
        <div className="mt-2 flex max-w-xl flex-col gap-3">
          <p className="text-sm leading-relaxed text-muted">
            아래 주소를 캘린더 앱에 등록하면 소속된 모든 공대의 일정이 자동으로 들어와요. 새 일정과 취소도 앱이 알아서 반영하지만, 앱에 따라 몇 시간 늦을 수 있어요.
          </p>
          {token.error ? <ErrorNotice error={token.error} onRetry={() => token.refetch()} /> : (
            <>
              <input readOnly value={url} aria-label="캘린더 구독 주소" onFocus={(e) => e.currentTarget.select()}
                className="min-h-11 w-full border border-elevated bg-surface px-3 text-sm" />
              <div className="flex flex-wrap gap-2">
                <Button size="sm" disabled={!url} onClick={copy}>주소 복사</Button>
                {url && <a href={url.replace(/^https?:/, 'webcal:')} className="inline-flex min-h-9 items-center border border-elevated px-3 text-sm hover:text-gold">애플·기본 캘린더로 열기</a>}
                <Button size="sm" variant="danger" onClick={() => setConfirm(true)}>주소 다시 만들기</Button>
              </div>
              <ul className="list-disc pl-5 text-sm leading-relaxed text-muted">
                <li>구글 캘린더: 설정 → 캘린더 추가 → URL로 추가에 붙여 넣기</li>
                <li>이 주소를 아는 사람은 내 일정(제목·시간·참석 응답)을 볼 수 있으니 공개하지 마세요. 새어 나갔다면 다시 만들어 이전 주소를 막을 수 있어요.</li>
              </ul>
            </>
          )}
        </div>
      )}
      <ConfirmDialog open={confirm} danger title="구독 주소를 다시 만들까요?" confirmLabel="다시 만들기" loading={rotate.isPending}
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          try { await rotate.mutateAsync(); toast.success('새 주소를 만들었어요. 캘린더 앱에서 다시 등록해 주세요.'); setConfirm(false) }
          catch (e) { toast.error(toUserMessage(e)) }
        }}>
        이전 주소는 바로 막혀요. 이미 등록한 캘린더 앱에서는 새 주소로 다시 등록해야 해요.
      </ConfirmDialog>
    </section>
  )
}
