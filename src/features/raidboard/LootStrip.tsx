import type { ReactNode } from 'react'

/** 이번 주 장비 분배 현황 한 줄. 대시보드와 랜딩 예시에서 같은 모양으로 씁니다. */
export function LootStrip({ total, delivered, pending, action }: { total: number; delivered: number; pending: number; action?: ReactNode }) {
  const pct = total > 0 ? Math.round((delivered / total) * 100) : 0
  return (
    <section aria-label="장비 분배 현황" className="flex flex-wrap items-center gap-x-6 gap-y-2.5 border border-elevated bg-surface px-4 py-3.5">
      <p className="shrink-0">
        <span className="font-display text-xs tracking-[0.2em] text-gold">LOOT</span>
        <span className="ml-2.5 text-xs text-muted">장비 분배</span>
      </p>
      <div className="min-w-0 flex-1 basis-64">
        {total === 0 ? <p className="text-sm text-muted">이번 주 기록한 드랍이 아직 없어요.</p> : (
          <>
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 text-sm">
              <span>이번 주 드랍 <b className="font-mono font-semibold tabular-nums">{total}</b>건 중 <b className="font-mono font-semibold tabular-nums text-ok">{delivered}</b>건 지급</span>
              {pending > 0 ? <span className="text-warn">분배 대기 <b className="font-mono font-semibold tabular-nums">{pending}</b>건</span> : <span className="text-ok">모두 지급했어요</span>}
            </p>
            <div className="mt-2 h-1.5 max-w-[26rem] rounded-[1px] bg-elevated" aria-hidden><div className="h-1.5 rounded-[1px] bg-ok" style={{ width: `${pct}%` }} /></div>
          </>
        )}
      </div>
      {action}
    </section>
  )
}
