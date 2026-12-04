import { describe, expect, it } from 'vitest'
import { iconUrl, searchGear, type GearItem } from './gear'

const item = (name: string, level: number, slot: GearItem['slot'] = 'WEAPON', icon = 1): GearItem => ({ name, level, slot, icon })
const list = [
  item('영웅 머리 방어구', 730, 'HEAD'),
  item('절 알렉산더 레이피어', 500),
  item('신기원 공격대 귀걸이', 690, 'EARRING'),
  item('신기원 수호자 귀걸이', 690, 'EARRING'),
  item('영웅의 귀걸이', 700, 'EARRING'),
  item('고대 영웅 반지', 400, 'RING'),
]

describe('searchGear', () => {
  it('빈 검색어는 아무것도 돌려주지 않는다', () => {
    expect(searchGear(list, '')).toEqual([])
    expect(searchGear(list, '   ')).toEqual([])
  })
  it('이름 일부로 찾는다', () => {
    expect(searchGear(list, '귀걸이').map((i) => i.name)).toContain('신기원 공격대 귀걸이')
  })
  it('띄어쓰기로 나눈 낱말이 모두 들어 있어야 한다', () => {
    expect(searchGear(list, '신기원 수호자').map((i) => i.name)).toEqual(['신기원 수호자 귀걸이'])
    expect(searchGear(list, '수호자 신기원').map((i) => i.name)).toEqual(['신기원 수호자 귀걸이'])
  })
  it('검색어로 시작하는 것을 먼저, 그다음 아이템 레벨이 높은 순으로 보여 준다', () => {
    expect(searchGear(list, '영웅').map((i) => i.name)).toEqual(['영웅 머리 방어구', '영웅의 귀걸이', '고대 영웅 반지'])
  })
  it('개수를 제한한다', () => {
    expect(searchGear(list, '', 1)).toHaveLength(0)
    expect(searchGear(list, '귀걸이', 2)).toHaveLength(2)
  })
  it('영문은 대소문자를 가리지 않는다', () => {
    expect(searchGear([item('Alpha Rapier', 10)], 'alpha')).toHaveLength(1)
  })
})

describe('iconUrl', () => {
  it('6자리 번호와 1000단위 폴더로 주소를 만든다', () => {
    expect(iconUrl(36763)).toBe('https://v2.xivapi.com/api/asset?path=ui%2Ficon%2F036000%2F036763.tex&format=png')
    expect(iconUrl(1234)).toBe('https://v2.xivapi.com/api/asset?path=ui%2Ficon%2F001000%2F001234.tex&format=png')
    expect(iconUrl(123456)).toContain('123000%2F123456.tex')
  })
})
