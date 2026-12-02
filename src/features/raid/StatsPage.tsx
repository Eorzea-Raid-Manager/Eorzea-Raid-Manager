import { useMemo, useState } from 'react'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { SelectInput } from '@/components/ui/Fields'
import { usePartyContext } from '@/features/parties/PartyContext'
import { addDays, kstInputToIso, todayKey } from '@/lib/schedule'
import { formatRate, overallRate } from '@/lib/stats'
import { usePartyStats } from './api'

const RANGES = [['30', '최근 30일'], ['90', '최근 90일'], ['365', '최근 1년']] as const

/** 의존성 없이 그리는 가로 막대. 색은 한 가지로 두고 값은 글자로 함께 적습니다. */
function Bar({ value }: { value: number | null }) {
  return (
    <div className="h-2 w-full bg-elevated" role="img" aria-label={`참석률 ${formatRate(value)}`}>
      <div className="h-full bg-gold" style={{ width: `${Math.round((value ?? 0) * 100)}%` }} />
    </div>
  )
}

export function StatsPage() {
  const { party } = usePartyContext()
  const [range, setRange] = useState<string>('90')
  const { from, to } = useMemo(() => {
    const today = todayKey()
    return { from: kstInputToIso(`${addDays(today, -Number(range))}T00:00`), to: kstInputToIso(`${addDays(today, 1)}T00:00`) }
  }, [range])
  const q = usePartyStats(party.id, from, to)

  return (
    <div className="flex flex-col gap-6">
      <div className="max-w-48">
        <SelectInput label="기간" value={range} onChange={(e) => setRange(e.target.value)}>
          {RANGES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </SelectInput>
      </div>
      {q.isLoading ? <LoadingBlock /> : q.error ? <ErrorNotice error={q.error} onRetry={() => q.refetch()} /> : q.data && (
        <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 border-y border-elevated py-4 sm:grid-cols-4">
            <Stat label="진행한 일정" value={`${q.data.schedules_total}회`} sub={q.data.schedules_cancelled ? `취소 ${q.data.schedules_cancelled}회` : undefined} />
            <Stat label="평균 참석률" value={formatRate(overallRate(q.data.attended, q.data.expected))} />
            <Stat label="트라이" value={`${q.data.attempts_total}회`} sub={q.data.attempts_clear ? `클리어 ${q.data.attempts_clear}회` : undefined} />
            <Stat label="클리어한 레이드" value={`${q.data.clears}개`} />
          </dl>

          <section aria-labelledby="by-member">
            <h2 id="by-member" className="mb-1 text-lg font-bold">공대원별 참석률</h2>
            <p className="mb-3 text-xs text-muted">응답하지 않은 일정은 불참과 같이 계산해요. 가입 전 일정은 빼요.</p>
            {q.data.members.length === 0 ? <p className="text-sm text-muted">데이터가 없어요.</p> : (
              <ul className="flex flex-col gap-3">
                {[...q.data.members].sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1)).map((m) => (
                  <li key={m.user_id} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3 text-sm sm:grid-cols-[9rem_1fr_3rem]">
                    <span className="truncate">{m.nickname}</span>
                    <Bar value={m.rate} />
                    <span className="text-right tabular-nums">{formatRate(m.rate)}</span>
                    <span className="col-span-3 -mt-1.5 text-xs text-muted">참석 {m.available} · 부분 {m.partial} · 불참 {m.unavailable} · 미응답 {m.pending}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section aria-labelledby="by-month">
            <h2 id="by-month" className="mb-3 text-lg font-bold">월별 참석률</h2>
            {q.data.monthly.length === 0 ? <p className="text-sm text-muted">끝난 일정이 아직 없어요.</p> : (
              <ul className="flex flex-col gap-3">
                {q.data.monthly.map((m) => (
                  <li key={m.month} className="grid grid-cols-[6.5rem_1fr_3rem] items-center gap-3 text-sm sm:grid-cols-[9rem_1fr_3rem]">
                    <span className="whitespace-nowrap">{m.month.replace('-', '.')} <span className="text-xs text-muted">{m.schedules}회</span></span>
                    <Bar value={m.rate} />
                    <span className="text-right tabular-nums">{formatRate(m.rate)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
      {sub && <dd className="text-xs text-muted">{sub}</dd>}
    </div>
  )
}
