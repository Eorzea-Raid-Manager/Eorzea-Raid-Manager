// 표를 .csv로 내려받습니다. 서버 없이 브라우저에서 만들고, 엑셀에서 한글이 깨지지 않게 BOM을 붙입니다.
import { LOOT_SLOT_LABEL, LOOT_VIA_LABEL, RAID_STATUS_LABEL } from '@/lib/labels'
import type { LootRecord, RaidAttempt, RaidProgress } from '@/types/db'

/** 셀 하나를 CSV 규칙에 맞게 감쌉니다. 수식으로 읽힐 수 있는 맨 앞 문자(= + - @)는 막습니다. */
export function csvCell(value: string | number | null | undefined) {
  let s = value == null ? '' : String(value)
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`
  return /[",\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s
}

export function buildCsv(header: string[], rows: (string | number | null | undefined)[][]) {
  return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n'
}

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Asia/Seoul' }) : '')

export function lootCsv(rows: LootRecord[], jobName: (code: string) => string, raidName: (id: string | null) => string) {
  return buildCsv(
    ['날짜', '아이템', '부위', '획득 방식', '받은 사람', '직업', '레이드', '층', '지급 상태', '지급일', '메모'],
    rows.map((r) => [
      r.obtained_on, r.item_name, LOOT_SLOT_LABEL[r.slot], LOOT_VIA_LABEL[r.acquired_via], r.recipient_name,
      r.job_code ? jobName(r.job_code) : '', raidName(r.raid_progress_id), r.floor, r.delivered_at ? '지급 완료' : '대기', day(r.delivered_at), r.note,
    ]),
  )
}

export function raidCsv(rows: RaidProgress[], attempts: RaidAttempt[]) {
  const wipes = new Map<string, number>()
  const clears = new Map<string, number>()
  for (const a of attempts) {
    const m = a.result === 'CLEAR' ? clears : wipes
    m.set(a.raid_progress_id, (m.get(a.raid_progress_id) ?? 0) + 1)
  }
  return buildCsv(
    ['레이드', '층', '상태', '현재 진행', '목표', '전멸 횟수', '클리어 횟수', '클리어일', '메모'],
    rows.map((r) => [
      r.raid_name, r.floor, RAID_STATUS_LABEL[r.status], r.current_progress, r.target_progress,
      wipes.get(r.id) ?? 0, clears.get(r.id) ?? 0, day(r.cleared_at), r.notes,
    ]),
  )
}

export function attemptsCsv(rows: RaidAttempt[], raidName: (id: string) => string) {
  return buildCsv(
    ['레이드', '회차', '결과', '날짜', '메모'],
    [...rows].sort((a, b) => a.attempted_at.localeCompare(b.attempted_at)).map((a) => [
      raidName(a.raid_progress_id), a.attempt_no, a.result === 'CLEAR' ? '클리어' : '전멸', day(a.attempted_at), a.progress_note,
    ]),
  )
}

export function downloadCsv(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.csv') ? filename : `${filename}.csv`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
