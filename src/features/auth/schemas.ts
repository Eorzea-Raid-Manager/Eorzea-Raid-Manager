import { z } from 'zod'

const email = z.email('이메일 형식이 올바르지 않아요.')
const newPassword = z.string().min(8, '비밀번호는 8자 이상이어야 해요.').max(72, '비밀번호는 72자 이하여야 해요.')

export const loginSchema = z.object({
  email,
  password: z.string().min(1, '비밀번호를 입력해 주세요.'),
})

export const signupSchema = z
  .object({
    nickname: z.string().trim().min(2, '닉네임은 2자 이상이에요.').max(20, '닉네임은 20자 이하예요.'),
    email,
    password: newPassword,
    passwordConfirm: z.string(),
    agree: z.boolean().refine((v) => v, '이용약관과 개인정보 처리방침에 동의해 주세요.'),
  })
  .refine((v) => v.password === v.passwordConfirm, { message: '비밀번호가 서로 달라요.', path: ['passwordConfirm'] })

export const resetRequestSchema = z.object({ email })

export const updatePasswordSchema = z
  .object({ password: newPassword, passwordConfirm: z.string() })
  .refine((v) => v.password === v.passwordConfirm, { message: '비밀번호가 서로 달라요.', path: ['passwordConfirm'] })

export type LoginValues = z.infer<typeof loginSchema>
export type SignupValues = z.infer<typeof signupSchema>
export type ResetRequestValues = z.infer<typeof resetRequestSchema>
export type UpdatePasswordValues = z.infer<typeof updatePasswordSchema>
