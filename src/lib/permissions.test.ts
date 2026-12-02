import { describe, expect, it } from 'vitest'
import { can } from './permissions'

describe('can', () => {
  it('공대장은 항상 허용된다', () => {
    expect(can('OWNER', {}, 'ANNOUNCE')).toBe(true)
  })
  it('부공대장은 허용된 기능만 쓸 수 있다', () => {
    expect(can('SUB_LEADER', { MEMBER_MANAGE: true, ANNOUNCE: false }, 'MEMBER_MANAGE')).toBe(true)
    expect(can('SUB_LEADER', { MEMBER_MANAGE: true, ANNOUNCE: false }, 'ANNOUNCE')).toBe(false)
    expect(can('SUB_LEADER', undefined, 'MEMBER_MANAGE')).toBe(false)
  })
  it('일반 공대원과 비소속은 허용되지 않는다', () => {
    expect(can('MEMBER', { MEMBER_MANAGE: true }, 'MEMBER_MANAGE')).toBe(false)
    expect(can(null, { MEMBER_MANAGE: true }, 'MEMBER_MANAGE')).toBe(false)
  })
})
