import { dayKey, WEEKDAY_SHORT } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'

/** 예: 12/10(목) 21:00~24:00 */
export function optionLabel(startIso: string, endIso: string) {
  const wd = WEEKDAY_SHORT[new Date(`${dayKey(startIso)}T00:00:00Z`).getUTCDay()]
  return `${formatSeoul(startIso, 'M/d')}(${wd}) ${formatSeoul(startIso, 'HH:mm')}~${formatSeoul(endIso, 'HH:mm')}`
}

export type Tally = { yes: string[]; maybe: string[]; no: string[] }

export function tallyOption(optionId: string, votes: { option_id: string; user_id: string; answer: string }[]): Tally {
  const t: Tally = { yes: [], maybe: [], no: [] }
  for (const v of votes) {
    if (v.option_id !== optionId) continue
    if (v.answer === 'YES') t.yes.push(v.user_id)
    else if (v.answer === 'MAYBE') t.maybe.push(v.user_id)
    else t.no.push(v.user_id)
  }
  return t
}

/** 가능 인원이 가장 많은 후보, 같으면 애매 인원이 많은 후보, 그래도 같으면 빠른 시간 */
export function bestOption<T extends { id: string }>(options: T[], votes: { option_id: string; user_id: string; answer: string }[]): string | null {
  let best: { id: string; yes: number; maybe: number } | null = null
  for (const o of options) {
    const t = tallyOption(o.id, votes)
    if (t.yes.length === 0 && t.maybe.length === 0) continue
    if (!best || t.yes.length > best.yes || (t.yes.length === best.yes && t.maybe.length > best.maybe)) best = { id: o.id, yes: t.yes.length, maybe: t.maybe.length }
  }
  return best?.id ?? null
}
