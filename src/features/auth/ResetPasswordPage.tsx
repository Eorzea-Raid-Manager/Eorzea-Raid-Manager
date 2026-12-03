import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Fields'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { checkEmailAvailable } from './emailCheck'
import { resetRequestSchema, type ResetRequestValues } from './schemas'

export function ResetPasswordPage() {
  const [serverError, setServerError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ResetRequestValues>({ resolver: zodResolver(resetRequestSchema) })

  const onSubmit = handleSubmit(async ({ email }) => {
    setServerError(null)
    // 가입 화면의 중복 확인과 같은 함수를 씁니다. (분당 호출 수 제한이 걸려 있어요.)
    try {
      if (await checkEmailAvailable(email)) {
        return setServerError('가입된 계정이 없는 이메일이에요. 이메일 인증을 마치지 않았다면 가입 화면에서 다시 가입해 주세요.')
      }
    } catch (e) {
      return setServerError(toUserMessage(e))
    }
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/update-password` })
    if (error) return setServerError(toUserMessage(error))
    setSent(true)
  })

  return (
    <>
      <h1 className="text-2xl font-bold">비밀번호 재설정</h1>
      {sent ? (
        <p className="mt-4 text-sm leading-relaxed text-muted">재설정 링크를 보냈어요. 메일함을 확인해 주세요. 몇 분이 지나도 오지 않으면 스팸함도 확인해 주세요.</p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
          <p className="text-sm text-muted">가입할 때 쓴 이메일을 입력하면 재설정 링크를 보내드려요.</p>
          <TextInput label="이메일" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
          {serverError && <p role="alert" className="text-sm text-danger">{serverError}</p>}
          <Button type="submit" loading={isSubmitting}>재설정 메일 보내기</Button>
        </form>
      )}
      <p className="mt-6 text-sm"><Link to="/login">로그인 화면으로</Link></p>
    </>
  )
}
