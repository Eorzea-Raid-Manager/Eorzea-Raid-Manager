import { describe, expect, it } from 'vitest'
import { toUserMessage } from './errors'

describe('toUserMessage', () => {
  it('서버 오류 문장을 한국어로 바꾼다', () => {
    expect(toUserMessage({ message: 'party is full' })).toBe('공대 정원이 가득 찼어요.')
    expect(toUserMessage({ message: 'forbidden' })).toBe('이 작업을 할 권한이 없어요.')
    expect(toUserMessage(new Error('Invalid login credentials'))).toBe('이메일 또는 비밀번호가 맞지 않아요.')
  })
  it('모르는 오류는 일반 문구로 보여주고 내부 메시지를 노출하지 않는다', () => {
    expect(toUserMessage({ message: 'relation "x" does not exist' })).toBe('문제가 생겼어요. 잠시 후 다시 시도해 주세요.')
    expect(toUserMessage(undefined)).toBe('문제가 생겼어요. 잠시 후 다시 시도해 주세요.')
  })
})
