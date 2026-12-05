import type { CSSProperties, ReactNode } from 'react'
import { JobIcon } from '@/components/common/JobIcon'
import { ATTENDANCE_LABEL } from '@/lib/labels'
import { summarizeArrival, summarizeBoard, type BoardRow, type BoardState, type RecentResponse } from '@/lib/raidBoard'
import { formatSeoul } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { AttendanceStatus, PositionKind } from '@/types/db'

/**
 * 레이드 상황판. 게임 UI 창처럼 보이는 여러 창(다음 임무·파티 리스트·준비 확인·도착 시간·최근 응답)으로,
 * 랜딩(예시 데이터)과 대시보드(실제 응답)에서 같은 모양으로 씁니다.
 *
 * 넓은 화면: 왼쪽 파티 리스트·도착 시간 / 오른쪽 준비 확인·내 응답·최근 응답.
 * 좁은 화면: 다음 임무 → 내 응답 → 준비 확인 → 파티 리스트 → 도착 시간 → (분배) → 최근 응답.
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

export function Frame({ en, ko, right, children, className }: { en: string; ko: string; right?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section aria-label={ko} className={cn('relative flex flex-col border bg-surface shadow-[inset_0_0_0_1px_#0a0c10]', FRAME, className)}>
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
  if (state === 'PARTIAL') return <div className={base} style={{ backgroundImage: 'linear-gradient(90deg,var(--color-ok) 0 33%,var(--color-elevated) 33%)' }} />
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
    <li className={cn('grid grid-cols-[1.5rem_1.75rem_minmax(0,1fr)_5rem] items-center gap-3 border-b border-elevated px-4 py-3.5 last:border-b-0', row.me && 'bg-gold/10')}>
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

function Legend() {
  const item = (cls: string, style: CSSProperties | undefined, label: string) => (
    <span className="inline-flex items-center gap-1.5">
      <span aria-hidden className={cn('h-1.5 w-[18px]', cls)} style={style} />
      <span className="text-xs text-muted">{label}</span>
    </span>
  )
  return (
    <div className={cn('flex flex-wrap gap-x-4 gap-y-2 border-t bg-elevated/40 px-4 py-3', FRAME)}>
      {item('bg-ok', undefined, '참석')}
      {item('', { backgroundImage: 'linear-gradient(90deg,var(--color-ok) 0 33%,var(--color-elevated) 33%)' }, '부분 참석')}
      {item('border border-warn', { backgroundImage: HATCH }, '응답 대기')}
      {item('bg-elevated', undefined, '불참')}
    </div>
  )
}

const clock = (ms: number) => formatSeoul(new Date(ms), 'HH:mm')

function barLabel(b: { arrivalAt: number | null; leaveAt: number | null; unknown: boolean }) {
  if (b.unknown) return '시간 미정'
  if (b.arrivalAt && b.leaveAt) return `${clock(b.arrivalAt)} – ${clock(b.leaveAt)}`
  return b.arrivalAt ? `${clock(b.arrivalAt)} 합류` : `${clock(b.leaveAt!)} 퇴장`
}

function Arrival({ rows, startMs, endMs, className }: { rows: BoardRow[]; startMs: number; endMs: number; className?: string }) {
  const a = summarizeArrival(rows, startMs, endMs)
  const waiting = rows.filter((r) => r.state === 'PENDING').length
  const ticks = [...a.slots.map((s) => s.from), a.slots[a.slots.length - 1]!.to]
  const grid = 'grid grid-cols-[2.75rem_minmax(0,1fr)] items-center gap-2'
  return (
    <Frame en="ARRIVAL" ko="도착 시간" className={className} right={<span className="font-mono text-xs text-muted">{clock(startMs)} – {clock(endMs)}</span>}>
      <div className="px-4 pb-3.5 pt-3">
        <div className={grid} aria-hidden>
          <span />
          <div className="relative h-4 font-mono text-[11px] text-muted">
            {ticks.map((t, i) => (
              <span key={t} className="absolute top-0" style={{ left: `${(i / (ticks.length - 1)) * 100}%`, transform: `translateX(${i === 0 ? '0' : i === ticks.length - 1 ? '-100%' : '-50%'})` }}>{clock(t)}</span>
            ))}
          </div>
        </div>
        <div className={cn(grid, 'mt-1.5')}>
          <span className="text-xs text-muted">확정</span>
          <ul className="grid gap-0.5" style={{ gridTemplateColumns: `repeat(${a.slots.length}, minmax(0,1fr))` }}>
            {a.slots.map((s) => (
              <li key={s.from} className="relative flex h-[42px] items-center justify-center border border-elevated bg-bg font-mono text-base font-semibold text-ok">
                <span className="sr-only">{clock(s.from)}부터 </span>
                {s.count}<span className="text-[11px] font-normal text-muted">/{a.total}</span>
                <span aria-hidden className="absolute bottom-0 left-0 h-[3px] bg-ok" style={{ width: `${a.total ? (s.count / a.total) * 100 : 0}%` }} />
              </li>
            ))}
          </ul>
        </div>
        {a.bars.map((b) => (
          <div key={b.key} className={cn(grid, 'mt-2')}>
            <span className="truncate text-xs font-semibold">{b.name}</span>
            <div className="relative h-6 border border-elevated bg-[#1d2128]">
              <span
                className={cn('absolute -bottom-px -top-px flex items-center overflow-hidden whitespace-nowrap px-2 font-mono text-[11px] font-semibold', b.unknown ? 'bg-elevated text-muted' : 'bg-ok text-bg')}
                style={{ left: `${b.from * 100}%`, right: `${(1 - b.to) * 100}%` }}
              >{barLabel(b)}</span>
            </div>
          </div>
        ))}
        {waiting > 0 && (
          <p className="mt-3 text-xs leading-relaxed text-muted">
            응답 대기 {waiting}명이 모두 참석하면 최대 <b className="font-mono font-semibold text-ink">{a.max}/{a.total}</b>까지 모입니다.
          </p>
        )}
      </div>
    </Frame>
  )
}

const FROM_LABEL: Record<AttendanceStatus, string> = { PENDING: '대기', AVAILABLE: '참석', PARTIAL: '부분', UNAVAILABLE: '불참' }
const TO_TONE: Record<AttendanceStatus, string> = { AVAILABLE: 'text-ok', PARTIAL: 'text-ok', UNAVAILABLE: 'text-muted', PENDING: 'text-warn' }

function Recent({ items, right, className, sample }: { items: RecentResponse[]; right?: ReactNode; className?: string; sample?: boolean }) {
  return (
    <Frame en="RECENT" ko="최근 응답" className={className} right={right}>
      {items.length === 0 ? <p className="flex-1 px-4 py-3 text-xs text-muted">아직 응답한 사람이 없어요.</p> : (
        <ul className="flex-1 bg-black/20 px-4 py-2.5 font-mono text-xs leading-relaxed">
          {items.map((r) => (
            <li key={r.key} className="flex flex-wrap gap-x-2 py-1">
              <span className="text-[#6b7280]">{formatSeoul(r.at, sample ? 'HH:mm' : 'MM.dd HH:mm')}</span>
              <span className="font-semibold text-ink">{r.name}</span>
              <span className={TO_TONE[r.to]}>{FROM_LABEL[r.from]} → {r.to === 'PARTIAL' ? FROM_LABEL.PARTIAL : ATTENDANCE_LABEL[r.to]}{r.note ? ` · ${r.note}` : ''}</span>
            </li>
          ))}
        </ul>
      )}
    </Frame>
  )
}

export interface RaidBoardViewProps {
  rows: BoardRow[]
  party: string
  title: string
  /** "화 12.08 21:00 – 24:00" */
  when: string
  /** 일정 시작·끝(ms). 도착 시간 창의 가로축이 됩니다. */
  startMs: number
  endMs: number
  /** "2일 3시간" 같은 남은 시간. 비워 두면 표시하지 않습니다. */
  left?: string
  /** "오늘 24:00" 같은 응답 마감. 비워 두면 표시하지 않습니다. */
  deadline?: string
  sample?: boolean
  action?: ReactNode
  /** 맨 위 공지 한 줄 */
  notice?: ReactNode
  /** 준비 확인 카드 맨 아래: 준비 확인 보내기 */
  sendSlot?: ReactNode
  /** 오른쪽 열: 내 응답 창의 내용 */
  mySlot?: ReactNode
  /** 최근 응답 창 */
  recent?: RecentResponse[]
  recentAction?: ReactNode
  /** 두 열 아래 전체 폭 한 줄 (장비 분배) */
  bottom?: ReactNode
}

export function RaidBoardView({ rows, party, title, when, startMs, endMs, left, deadline, sample, action, notice, sendSlot, mySlot, recent, recentAction, bottom }: RaidBoardViewProps) {
  const sum = summarizeBoard(rows)
  const c = sum.count
  const detail = [c.PARTIAL ? `부분 ${c.PARTIAL}` : '', c.PENDING ? `대기 ${c.PENDING}` : '', c.ABSENT ? `불참 ${c.ABSENT}` : '', c.EMPTY ? `빈 자리 ${c.EMPTY}` : ''].filter(Boolean).join(' · ')
  // 좁은 화면에서만 순서를 바꾸고, 넓은 화면(lg)에서는 두 열로 나뉩니다.
  const narrow = 'lg:order-none'
  return (
    <div className="flex flex-col gap-4">
      {notice}
      <Frame en="NEXT DUTY" ko="다음 임무" right={sample ? <span className="text-xs text-muted">예시</span> : action}>
        <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3 px-5 py-4">
          <div className="min-w-0">
            <p className="text-xs text-gold">{party}</p>
            <p className="mt-1 text-xl font-bold leading-tight md:text-2xl">{title}</p>
            <p className="mt-1 text-[13px] text-muted">{when}</p>
          </div>
          {(left || deadline) && (
            <p className="flex flex-wrap items-baseline gap-x-4 gap-y-1 text-[13px] text-muted lg:justify-end">
              {left && <span>시작까지 <b className="ml-1 font-mono text-[17px] font-semibold text-gold">{left}</b></span>}
              {deadline && <span>응답 마감 <b className="ml-1 font-mono font-semibold text-ink">{deadline}</b></span>}
            </p>
          )}
        </div>
      </Frame>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_21rem] lg:items-stretch">
        <div className="contents lg:flex lg:flex-col lg:gap-4">
          <Frame en="PARTY LIST" ko="파티 리스트" className={cn('order-3', narrow)} right={<span className="font-mono text-xs text-muted">{sum.total}명</span>}>
            <ul>{rows.map((r, i) => <PartyRow key={r.key} row={r} n={i + 1} />)}</ul>
            <Legend />
          </Frame>
          <Arrival rows={rows} startMs={startMs} endMs={endMs} className={cn('order-4 lg:flex-1', narrow)} />
        </div>

        <div className="contents lg:flex lg:flex-col lg:gap-4">
          {mySlot && <Frame en="MY RESPONSE" ko="내 응답" className={cn('order-1 lg:order-2', narrow)}>{mySlot}</Frame>}
          <Frame en="READY CHECK" ko="준비 확인" className={cn('order-2 lg:order-1')}>
            <div className="px-4 pb-4 pt-5">
              <div className="flex items-baseline justify-between gap-3">
                <p className="font-mono text-[2.5rem] font-semibold leading-none tabular-nums">
                  {sum.ready}<span className="text-xl text-muted">/{sum.total}</span>
                </p>
                <p className="text-right text-xs text-muted">{detail}</p>
              </div>
              <div className="mt-3.5 flex gap-1 px-1" aria-hidden>{rows.map((r) => <Pip key={r.key} state={r.state} />)}</div>

              {sum.kinds.length > 0 && (
                <>
                  <p className="mt-5 font-display text-[11px] tracking-[0.18em] text-muted">PARTY COMPOSITION</p>
                  <div className="mt-2 flex gap-1.5">
                    {sum.kinds.map((k) => (
                      <div key={k.kind} className="min-w-0 flex-1 border border-elevated bg-bg px-1 py-2.5 text-center">
                        <span className="flex justify-center"><JobIcon code={KIND_ICON[k.kind]} size={20} /></span>
                        <p className={cn('mt-1 font-mono text-xl font-semibold tabular-nums', k.ready === k.total ? 'text-ok' : 'text-warn')}>
                          {k.ready}<span className="text-xs text-muted">/{k.total}</span>
                        </p>
                        <p className="text-[11px] text-muted">{KIND_LABEL[k.kind]}</p>
                      </div>
                    ))}
                  </div>
                </>
              )}

              {sum.waiting.length > 0 ? (
                <p className="mt-3.5 border-l-2 border-warn bg-warn/10 px-3 py-2.5 text-[13px] leading-relaxed text-warn">
                  응답을 기다리는 중: {sum.waiting.join(', ')}
                </p>
              ) : sum.total > 0 && sum.ready === sum.total ? (
                <p className="mt-3.5 border-l-2 border-ok bg-ok/10 px-3 py-2.5 text-[13px] leading-relaxed text-ok">모두 준비됐습니다.</p>
              ) : null}

              {sendSlot && <div className="mt-3.5">{sendSlot}</div>}
            </div>
          </Frame>
          {recent && <Recent items={recent} right={recentAction} sample={sample} className={cn('order-6 lg:order-3 lg:flex-1')} />}
        </div>

        {bottom && <div className="order-5 lg:order-none lg:col-span-2">{bottom}</div>}
      </div>
    </div>
  )
}
