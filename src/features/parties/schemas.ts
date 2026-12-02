import { z } from 'zod'

export const partySchema = z.object({
  name: z.string().trim().min(2, '공대 이름은 2자 이상이에요.').max(40, '공대 이름은 40자 이하예요.'),
  intro: z.string().trim().max(1000, '소개는 1000자 이하예요.'),
  type: z.enum(['EXTREME', 'SAVAGE', 'ULTIMATE', 'UNREAL', 'OTHER']),
  max_members: z
    .number({ error: '숫자를 입력해 주세요.' })
    .int('정수로 입력해 주세요.')
    .min(2, '정원은 2명 이상이에요.')
    .max(48, '정원은 48명 이하예요.'),
  recruit_status: z.enum(['OPEN', 'CLOSED']),
  is_public: z.boolean(),
  discord_invite_url: z
    .string()
    .trim()
    .regex(/^$|^https:\/\/(discord\.gg|discord\.com\/invite)\/[A-Za-z0-9-]{2,32}$/, '디스코드 초대 링크 형식이 아니에요. (예: https://discord.gg/abcdef)'),
  recruiting_jobs: z.array(z.string()),
  active_slots: z.array(z.string()),
  regular_schedule_note: z.string().trim().max(200, '200자 이하로 적어 주세요.'),
})
export type PartyFormValues = z.infer<typeof partySchema>

export const inviteSchema = z.object({
  expires_hours: z.number({ error: '유효 시간을 선택해 주세요.' }).int().min(1).max(720),
  max_uses: z.number().int().min(1, '1 이상으로 입력해 주세요.').max(100, '100 이하로 입력해 주세요.').nullable(),
})
