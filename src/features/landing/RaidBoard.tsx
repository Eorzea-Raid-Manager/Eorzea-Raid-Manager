import { RaidBoardView } from '@/features/raidboard/RaidBoardView'
import type { BoardRow } from '@/lib/raidBoard'

/**
 * 랜딩 화면의 레이드 상황판 예시. 실제 서비스에서 쓰는 화면과 같은 컴포넌트에 예시 데이터를 넣습니다.
 * 날짜는 일부러 적지 않았습니다(예시 화면이라 낡지 않도록).
 */
const row = (slot: string, kind: BoardRow['kind'], jobCode: string, jobName: string, name: string, state: BoardRow['state'], note: string | null = null): BoardRow =>
  ({ key: slot, slot, kind, jobCode, jobName, name, state, note, me: false })

const SAMPLE: BoardRow[] = [
  row('MT', 'TANK', 'PLD', '나이트', '서늬', 'READY'),
  row('ST', 'TANK', 'WAR', '전사', '리온', 'READY'),
  row('H1', 'HEALER', 'WHM', '백마도사', '세라', 'READY'),
  row('H2', 'HEALER', 'AST', '점성술사', '하나', 'PENDING'),
  row('M1', 'DPS', 'MNK', '몽크', '도윤', 'READY'),
  row('M2', 'DPS', 'DRG', '용기사', '하울', 'ABSENT', '출장'),
  row('R1', 'DPS', 'BRD', '음유시인', '유진', 'PARTIAL', '22:00 합류'),
  row('R2', 'DPS', 'BLM', '흑마도사', '이안', 'PENDING'),
]

export function RaidBoard() {
  return (
    <section className="border-t border-elevated">
      <div className="mx-auto max-w-5xl px-5 py-20">
        <h2 className="text-xl font-bold md:text-2xl">레이드 날, 누가 오는지 한눈에 봅니다</h2>
        <p className="mt-3 max-w-lg text-sm leading-relaxed text-muted">
          공대원이 응답하면 파티 리스트가 바로 채워집니다. 공대장은 노란 줄과 부족한 역할만 챙기면 됩니다.
        </p>
        <div className="mt-10">
          <RaidBoardView rows={SAMPLE} party="고정 공대 A" title="영웅 4층 진행" when="화요일 21:00 – 24:00 · 한국 시간" sample />
        </div>
        <p className="mt-3 text-xs leading-relaxed text-muted">디스코드를 연결하면 응답하지 않은 사람에게 시작 24시간 전에 한 번 더 알립니다.</p>
      </div>
    </section>
  )
}
