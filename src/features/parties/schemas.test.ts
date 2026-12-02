import { describe, expect, it } from 'vitest'
import { partySchema } from './schemas'

const valid = {
  name: '새벽의 검', intro: '', type: 'SAVAGE', max_members: 8, recruit_status: 'OPEN', is_public: false,
  discord_invite_url: '', recruiting_jobs: [], active_slots: [], regular_schedule_note: '',
}

describe('partySchema', () => {
  it('올바른 입력은 통과한다', () => {
    expect(partySchema.safeParse(valid).success).toBe(true)
  })
  it('이름 길이와 정원 범위를 검사한다', () => {
    expect(partySchema.safeParse({ ...valid, name: '가' }).success).toBe(false)
    expect(partySchema.safeParse({ ...valid, max_members: 1 }).success).toBe(false)
    expect(partySchema.safeParse({ ...valid, max_members: 49 }).success).toBe(false)
    expect(partySchema.safeParse({ ...valid, max_members: Number.NaN }).success).toBe(false)
  })
  it('디스코드 링크는 공식 초대 주소만 허용한다', () => {
    expect(partySchema.safeParse({ ...valid, discord_invite_url: 'https://discord.gg/abcdef' }).success).toBe(true)
    expect(partySchema.safeParse({ ...valid, discord_invite_url: 'https://discord.com/invite/abc-def' }).success).toBe(true)
    expect(partySchema.safeParse({ ...valid, discord_invite_url: 'https://evil.example/discord.gg/abc' }).success).toBe(false)
    expect(partySchema.safeParse({ ...valid, discord_invite_url: 'http://discord.gg/abcdef' }).success).toBe(false)
  })
})
