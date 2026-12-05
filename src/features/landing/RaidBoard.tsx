import { LootStrip } from '@/features/raidboard/LootStrip'
import { RaidBoardView } from '@/features/raidboard/RaidBoardView'
import type { BoardRow, RecentResponse } from '@/lib/raidBoard'

/**
 * 랜딩 화면의 레이드 상황판 예시. 실제 서비스에서 쓰는 화면과 같은 컴포넌트에 예시 데이터를 넣습니다.
 * 날짜는 일부러 적지 않았습니다(예시 화면이라 낡지 않도록).
 */
const H = 3_600_000
// 화요일 21:00 – 24:00 (한국 시간). 시각만 보여 주므로 기준 날짜는 의미가 없습니다.
const START = Date.UTC(2026, 0, 6, 12, 0)
const END = START + 3 * H

type Extra = Partial<Pick<BoardRow, 'arrivalAt' | 'leaveAt'>>
const row = (slot: string, kind: BoardRow['kind'], jobCode: string, jobName: string, name: string, state: BoardRow['state'], note: string | null = null, extra: Extra = {}): BoardRow =>
  ({ key: slot, slot, kind, jobCode, jobName, name, state, note, arrivalAt: null, leaveAt: null, me: false, ...extra })

const SAMPLE: BoardRow[] = [
  row('MT', 'TANK', 'PLD', '나이트', '서늬', 'READY'),
  row('ST', 'TANK', 'WAR', '전사', '리온', 'READY'),
  row('H1', 'HEALER', 'WHM', '백마도사', '세라', 'READY'),
  row('H2', 'HEALER', 'AST', '점성술사', '하나', 'PENDING'),
  row('M1', 'DPS', 'MNK', '몽크', '도윤', 'READY'),
  row('M2', 'DPS', 'DRG', '용기사', '하울', 'ABSENT', '출장'),
  row('R1', 'DPS', 'BRD', '음유시인', '유진', 'PARTIAL', '22:00 합류', { arrivalAt: START + H }),
  row('R2', 'DPS', 'BLM', '흑마도사', '이안', 'PENDING'),
]

const RECENT: RecentResponse[] = [
  { key: 'r1', at: '2026-01-05T14:12:00Z', name: '세라', from: 'PENDING', to: 'AVAILABLE', note: null },
  { key: 'r2', at: '2026-01-05T13:40:00Z', name: '유진', from: 'PENDING', to: 'PARTIAL', note: '22:00 합류' },
  { key: 'r3', at: '2026-01-05T12:05:00Z', name: '하울', from: 'PENDING', to: 'UNAVAILABLE', note: '출장' },
]

/** 눌러 볼 수 없는 예시 화면의 버튼 모양 (실제 화면의 Button과 같은 크기·색) */
const fakeButton = 'inline-flex min-h-11 w-full items-center justify-center rounded-md px-4 text-sm font-medium'

function SampleMyResponse() {
  return (
    <div aria-hidden className="flex flex-col gap-3 px-4 pb-4 pt-3.5">
      <div className="flex items-center justify-between gap-3">
        <span className="text-[13px] text-muted">현재 응답</span>
        <span className="rounded-sm border border-ok px-2 py-0.5 text-xs text-ok">참석</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <span className={`${fakeButton} bg-gold text-bg`}>참석</span>
        <span className={`${fakeButton} border border-elevated text-ink`}>불참</span>
      </div>
      <p className="text-xs text-muted">부분 참석과 사유도 남길 수 있어요.</p>
    </div>
  )
}

function SampleSend() {
  return (
    <div aria-hidden>
      <span className={`${fakeButton} bg-gold text-bg`}>대기 중 2명에게 준비 확인 보내기</span>
      <p className="mt-2 text-center text-[11px] leading-relaxed text-muted">공대장과 운영진이 누르면 응답하지 않은 사람에게 알림이 갑니다.</p>
    </div>
  )
}

export function RaidBoard() {
  return (
    <section className="border-t border-elevated">
      <div className="mx-auto max-w-5xl px-5 py-20">
        <h2 className="text-xl font-bold md:text-2xl">레이드 날, 누가 오는지 한눈에 봅니다</h2>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
          공대원이 응답하면 파티 리스트가 바로 채워집니다. 몇 시에 몇 명이 모이는지 보이고, 공대장은 응답하지 않은 사람에게 준비 확인을 한 번에 보낼 수 있어요.
        </p>
        <div className="mt-10">
          <RaidBoardView
            rows={SAMPLE} party="고정 공대 A" title="영웅 4층 진행" when="화요일 21:00 – 24:00 · 한국 시간" startMs={START} endMs={END}
            left="2일 3시간" deadline="오늘 24:00" sample
            mySlot={<SampleMyResponse />} sendSlot={<SampleSend />} recent={RECENT}
            bottom={<LootStrip total={8} delivered={5} pending={3} />}
          />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">디스코드를 연결하면 응답하지 않은 사람에게 시작 24시간 전에 한 번 더 알립니다.</p>
      </div>
    </section>
  )
}
