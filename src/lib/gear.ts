// 아이템 이름 자동완성용 장비 목록. /data/gear-ko.json(한국 클라이언트 기준 장비 이름·아이콘 번호)을 처음 필요할 때 한 번만 받아 둡니다.
import type { LootSlot } from '@/types/db'

export type GearItem = { name: string; icon: number; level: number; slot: LootSlot }
export type GearData = { version: string; items: GearItem[] }

type Raw = { version: string; slots: LootSlot[]; items: Array<[string, number, number, number]> }

let cache: Promise<GearData> | null = null

export function loadGear(): Promise<GearData> {
  cache ??= fetch('/data/gear-ko.json')
    .then((res) => {
      if (!res.ok) throw new Error(`gear ${res.status}`)
      return res.json() as Promise<Raw>
    })
    .then((raw) => ({
      version: raw.version,
      items: raw.items.map(([name, icon, level, slot]) => ({ name, icon, level, slot: raw.slots[slot] })),
    }))
    .catch((e) => { cache = null; throw e })
  return cache
}

/** 아이콘 번호로 이미지 주소를 만듭니다. (6자리, 1000단위 폴더) */
export function iconUrl(icon: number) {
  const n = String(icon).padStart(6, '0')
  const folder = String(Math.floor(icon / 1000) * 1000).padStart(6, '0')
  return `https://v2.xivapi.com/api/asset?path=ui%2Ficon%2F${folder}%2F${n}.tex&format=png`
}

/**
 * 띄어쓰기로 나눈 낱말이 모두 이름에 들어 있는 장비를 찾습니다.
 * 이름이 검색어로 시작하는 것을 먼저, 그다음 아이템 레벨이 높은 순으로 보여 줍니다.
 */
export function searchGear(items: GearItem[], query: string, limit = 8): GearItem[] {
  const q = query.trim().toLowerCase()
  if (!q) return []
  const tokens = q.split(/\s+/)
  const hits: Array<{ item: GearItem; rank: number }> = []
  for (const item of items) {
    const name = item.name.toLowerCase()
    if (!tokens.every((t) => name.includes(t))) continue
    hits.push({ item, rank: name.startsWith(q) ? 0 : 1 })
  }
  hits.sort((a, b) => a.rank - b.rank || b.item.level - a.item.level || a.item.name.localeCompare(b.item.name, 'ko'))
  return hits.slice(0, limit).map((h) => h.item)
}
