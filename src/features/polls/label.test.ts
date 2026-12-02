import { describe, expect, it } from 'vitest'
import { bestOption, optionLabel, tallyOption } from './label'

describe('optionLabel', () => {
  it('서울 기준 날짜·요일·시간으로 보여 준다', () => {
    // 2026-12-10 12:00Z = 21:00 KST (목요일)
    expect(optionLabel('2026-12-10T12:00:00Z', '2026-12-10T15:00:00Z')).toBe('12/10(목) 21:00~00:00')
  })
})

const votes = [
  { option_id: 'a', user_id: '1', answer: 'YES' }, { option_id: 'a', user_id: '2', answer: 'MAYBE' },
  { option_id: 'b', user_id: '1', answer: 'YES' }, { option_id: 'b', user_id: '2', answer: 'YES' }, { option_id: 'b', user_id: '3', answer: 'NO' },
]

describe('집계', () => {
  it('후보별 가능·애매·불가 인원을 센다', () => {
    expect(tallyOption('b', votes)).toEqual({ yes: ['1', '2'], maybe: [], no: ['3'] })
  })
  it('가능 인원이 가장 많은 후보를 고른다', () => {
    expect(bestOption([{ id: 'a' }, { id: 'b' }], votes)).toBe('b')
  })
  it('가능 인원이 같으면 애매 인원이 많은 쪽, 응답이 없으면 없음', () => {
    const tie = [{ option_id: 'a', user_id: '1', answer: 'YES' }, { option_id: 'a', user_id: '2', answer: 'MAYBE' }, { option_id: 'b', user_id: '1', answer: 'YES' }]
    expect(bestOption([{ id: 'a' }, { id: 'b' }], tie)).toBe('a')
    expect(bestOption([{ id: 'a' }], [])).toBeNull()
  })
})
