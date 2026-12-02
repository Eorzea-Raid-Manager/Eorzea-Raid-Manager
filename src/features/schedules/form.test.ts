import { describe, expect, it } from 'vitest'
import { emptyValues, toInput, toRepeat, validate } from './form'

const base = () => ({ ...emptyValues('SAVAGE', '2030-01-07'), title: '영식 트라이' })

describe('일정 폼 검증', () => {
  it('기본값은 통과하고 시각은 한국 시간으로 변환된다', () => {
    const v = base()
    expect(validate(v, { editing: false })).toEqual({})
    const i = toInput(v)
    expect(i.start_at).toBe('2030-01-07T11:00:00.000Z')
    expect(i.end_at).toBe('2030-01-07T14:00:00.000Z')
  })
  it('종료가 시작보다 이르면 다음 날로 본다 (자정 넘김)', () => {
    const i = toInput({ ...base(), startTime: '22:00', endTime: '01:00' })
    expect(i.end_at).toBe('2030-01-07T16:00:00.000Z')
  })
  it('제목·주소·마감 오류', () => {
    const e = validate({ ...base(), title: ' ', reference_url: 'ftp://x', deadline: '2030-01-08T00:00' }, { editing: false })
    expect(Object.keys(e).sort()).toEqual(['deadline', 'reference_url', 'title'])
  })
  it('시작과 종료가 같으면 오류', () => {
    expect(validate({ ...base(), endTime: '20:00' }, { editing: false }).endTime).toBeTruthy()
  })
  it('반복: 요일·종료일·마감 시간 검증', () => {
    const r = { ...base(), repeatRule: 'WEEKLY' as const }
    expect(validate({ ...r, weekdays: [] }, { editing: false }).weekdays).toBeTruthy()
    expect(validate({ ...r, repeatUntil: '2030-01-01' }, { editing: false }).repeatUntil).toBeTruthy()
    expect(validate({ ...r, repeatUntil: '2030-08-01' }, { editing: false }).repeatUntil).toBeTruthy()
    expect(validate({ ...r, deadlineHoursBefore: '0' }, { editing: false }).deadlineHoursBefore).toBeTruthy()
    expect(validate({ ...r, repeatUntil: '2030-03-01', deadlineHoursBefore: '24' }, { editing: false })).toEqual({})
  })
  it('수정 화면에서는 반복 항목을 검사하지 않는다', () => {
    expect(validate({ ...base(), repeatRule: 'WEEKLY', weekdays: [] }, { editing: true })).toEqual({})
  })
  it('반복 입력 변환', () => {
    expect(toRepeat(base())).toBeNull()
    expect(toRepeat({ ...base(), repeatRule: 'BIWEEKLY', weekdays: [3, 1], deadlineHoursBefore: '12' }))
      .toEqual({ rule: 'BIWEEKLY', weekdays: [1, 3], until: null, deadlineHoursBefore: 12 })
  })
})
