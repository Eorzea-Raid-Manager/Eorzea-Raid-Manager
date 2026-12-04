import type { ReactNode } from 'react'
import { JobIcon } from '@/components/common/JobIcon'
import { summarizeBoard, type BoardRow, type BoardState } from '@/lib/raidBoard'
import { cn } from '@/lib/utils'
import type { PositionKind } from '@/types/db'

/**
 * 레이드 상황판. 게임 UI 창처럼 보이는 두 개의 창(파티 리스트·준비 확인)으로,
 * 랜딩(예시 데이터)과 대시보드(실제 응답)에서 같은 모양으로 씁니다.
 */
const FRAME = 'border-[#5b4f38]'
const HATCH = 'repeating-linear-gradient(135deg,#3a2f17 0 5px,#211c10 5px 10px)'
const KIND_LABEL: Record<PositionKind, string> = { TANK: '탱커', HEALER: '힐러', DPS: '딜러' }
/** 직업을 모르는 줄에서 역할 아이콘만 보여 주기 위한 대표 직업 */
const KIND_ICON: Record<PositionKind, string> = { TANK: 'PLD', HEALER: 'WHM', DPS: 'MNK' }

const STATE_TEXT: Record<BoardState, { text: string; tone: string }> = {
  READY: { text: 'READY', tone: 'text-ok' },
  PARTIAL: { text: '부분', tone: 'text-ok' },
  PENDING: { text: '응답 대기', tone: 'text-warn' },
  ABSENT: { text: '불참', tone: 'text-muted' },
  SUB: { text: '대타', tone: 'text-gold' },
  EMPTY: { text: '빈 자리', tone: 'text-muted' },
}

function Corners() {
  const c = 'pointer-events-none absolute size-2.5 border-gold'
  return (
    <>
      <span aria-hidden className={cn(c, '-left-px -top-px border-l-2 border-t-2')} />
      <span aria-hidden className={cn(c, '-right-px -top-px border-r-2 border-t-2')} />
      <span aria-hidden className={cn(c, '-bottom-px -left-px border-b-2 border-l-2')} />
      <span aria-hidden className={cn(c, '-bottom-px -right-px border-b-2 border-r-2')} />
    </>
  )
}

function Frame({ en, ko, right, children, className }: { en: string; ko: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={ko} className={cn('relative border bg-surface shadow-[inset_0_0_0_1px_#0a0c10]', FRAME, className)}>
      <Corners />
      <div className={cn('flex items-baseline justify-between gap-3 border-b bg-elevated px-4 py-2.5', FRAME)}>
        <p>
          <span className="font-display text-xs tracking-[0.2em] text-gold">{en}</span>
          <span className="ml-2.5 text-xs text-muted">{ko}</span>
        </p>
        {right}
      </div>
      {children}
    </section>
  )
}

function Gauge({ state }: { state: BoardState }) {
  const base = 'mt-1.5 h-1.5 rounded-[1px]'
  if (state === 'READY') return <div className={cn(base, 'bg-ok')} />
  if (state === 'SUB') return <div className={cn(base, 'bg-gold/70')} />
  if (state === 'PARTIAL') return <div className={base} style={{ backgroundImage: 'linear-gradient(90deg,var(--color-ok) 0 55%,var(--color-elevated) 55%)' }} />
  if (state === 'PENDING') return <div className={cn(base, 'border border-warn')} style={{ backgroundImage: HATCH }} />
  if (state === 'EMPTY') return <div className={cn(base, 'border border-dashed border-muted/50')} />
  return <div className={cn(base, 'bg-elevated')} />
}

function Pip({ state }: { state: BoardState }) {
  const style = { transform: 'skewX(-18deg)' }
  const base = 'h-3.5 flex-1'
  if (state === 'READY' || state === 'SUB') return <span className={cn(base, 'bg-ok')} style={style} />
  if (state === 'PARTIAL') return <span className={base} style={{ ...style, backgroundImage: 'linear-gradient(90deg,var(--color-ok) 0 50%,var(--color-elevated) 50%)' }} />
  if (state === 'PENDING') return <span className={cn(base, 'border border-warn')} style={{ ...style, backgroundImage: HATCH }} />
  return <span className={cn(base, 'bg-elevated')} style={style} />
}

function PartyRow({ row, n }: { row: BoardRow; n: number }) {
  const iconCode = row.jobCode ?? (row.kind ? KIND_ICON[row.kind] : null)
  const sub = [row.slot !== '—' ? row.slot : null, row.jobName].filter(Boolean).join(' · ')
  const text = STATE_TEXT[row.state]
  return (
    <li className={cn('grid grid-cols-[1.5rem_1.75rem_minmax(0,1fr)_5rem] items-center gap-3 border-b border-elevated px-4 py-2.5 last:border-b-0', row.me && 'bg-gold/10')}>
      <span className="border border-elevated text-center font-mono text-xs leading-5 text-muted">{n}</span>
      <span className="flex size-7 items-center justify-center rounded-sm border border-elevated bg-black/25">
        {iconCode ? <JobIcon code={iconCode} size={17} /> : null}
      </span>
      <div className={cn('min-w-0', row.state === 'ABSENT' && 'opacity-60')}>
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate text-[15px] font-semibold">{row.name ?? '비어 있음'}</span>
          {row.me && <span className="shrink-0 bg-gold px-1 text-[10px] font-bold text-bg">나</span>}
          {sub && <span className="hidden shrink-0 text-xs text-muted sm:inline">{sub}</span>}
        </div>
        <Gauge state={row.state} />
      </div>
      <p className={cn('text-right font-mono text-xs font-semibold leading-snug', text.tone)}>
        {text.text}
        {row.note && <span className="block text-[11px] font-normal text-muted">{row.note}</span>}
      </p>
    </li>
  )
}

export interface RaidBoardViewProps {
  rows: BoardRow[]
  party: string
  title: string
  /** "화 12.08 21:00 – 24:00" */
  when: string
  /** "2일 3시간" 같은 남은 시간. 비워 두면 표시하지 않습니다. */
  left?: string
  sample?: boolean
  action?: ReactNode
  /** 파티 리스트 아래 줄. 내 응답 바꾸기 같은 조작을 넣습니다. */
  footer?: ReactNode
}

export function RaidBoardView({ rows, party, title, when, left, sample, action, footer }: RaidBoardViewProps) {
  const sum = summarizeBoard(rows)
  const c = sum.count
  const detail = [c.PARTIAL ? `부분 ${c.PARTIAL}` : '', c.PENDING ? `대기 ${c.PENDING}` : '', c.ABSENT ? `불참 ${c.ABSENT}` : '', c.EMPTY ? `빈 자리 ${c.EMPTY}` : ''].filter(Boolean).join(' · ')
  return (
    <div className="flex flex-col gap-4">
      <Frame en="NEXT DUTY" ko="다음 임무" right={sample ? <span className="text-xs text-muted">예시</span> : action}>
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs text-gold">{party}</p>
            <p className="mt-1 text-xl font-bold leading-tight md:text-2xl">{title}</p>
            <p className="mt-1 font-mono text-xs text-muted">{when}</p>
          </div>
          {left && (
            <div className="text-right">
              <p className="font-display text-[11px] tracking-[0.2em] text-muted">COMMENCING IN</p>
              <p className="font-mono text-2xl font-semibold leading-tight text-gold md:text-3xl">{left}</p>
            </div>
          )}
        </div>
      </Frame>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-start">
        <Frame en="PARTY LIST" ko="파티 리스트" right={<span className="font-mono text-xs text-muted">{sum.total}명</span>}>
          <ul>{rows.map((r, i) => <PartyRow key={r.key} row={r} n={i + 1} />)}</ul>
          {footer && <div className={cn('border-t bg-elevated/40 px-4 py-3', FRAME)}>{footer}</div>}
        </Frame>

        <Frame en="READY CHECK" ko="준비 확인">
          <div className="px-4 pb-4 pt-5">
            <div className="flex items-baseline justify-between gap-3">
              <p className="font-mono text-[2.75rem] font-semibold leading-none tabular-nums">
                {sum.ready}<span className="text-2xl text-muted">/{sum.total}</span>
              </p>
              <p className="text-right text-xs text-muted">{detail}</p>
            </div>
            <div className="mt-4 flex gap-1 px-1" aria-hidden>{rows.map((r) => <Pip key={r.key} state={r.state} />)}</div>

            {sum.kinds.length > 0 && (
              <>
                <p className="mt-6 font-display text-[11px] tracking-[0.18em] text-muted">PARTY COMPOSITION</p>
                <div className="mt-2 flex gap-1.5">
                  {sum.kinds.map((k) => (
                    <div key={k.kind} className="min-w-0 flex-1 border border-elevated bg-bg px-1 py-3 text-center">
                      <span className="flex justify-center"><JobIcon code={KIND_ICON[k.kind]} size={22} /></span>
                      <p className={cn('mt-1.5 font-mono text-xl font-semibold tabular-nums', k.ready === k.total ? 'text-ok' : 'text-warn')}>
                        {k.ready}<span className="text-[13px] text-muted">/{k.total}</span>
                      </p>
                      <p className="text-[11px] text-muted">{KIND_LABEL[k.kind]}</p>
                    </div>
                  ))}
                </div>
              </>
            )}

            {sum.waiting.length > 0 ? (
              <p className="mt-4 border-l-2 border-warn bg-warn/10 px-3 py-2.5 text-[13px] leading-relaxed text-warn">
                응답을 기다리는 중: {sum.waiting.join(', ')}
              </p>
            ) : sum.total > 0 && sum.ready === sum.total ? (
              <p className="mt-4 border-l-2 border-ok bg-ok/10 px-3 py-2.5 text-[13px] leading-relaxed text-ok">모두 준비됐습니다.</p>
            ) : null}
          </div>
        </Frame>
      </div>
    </div>
  )
}
