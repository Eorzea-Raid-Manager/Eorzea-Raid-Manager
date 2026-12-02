import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Fields'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { resetRequestSchema, type ResetRequestValues } from './schemas'

export function ResetPasswordPage() {
  const [serverError, setServerError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<ResetRequestValues>({ resolver: zodResolver(resetRequestSchema) })

  const onSubmit = handleSubmit(async ({ email }) => {
    setServerError(null)
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/update-password` })
    if (error) return setServerError(toUserMessage(error))
    setSent(true)
  })

  return (
    <>
      <h1 className="text-2xl font-bold">비밀번호 재설정</h1>
      {sent ? (
        // 가입 여부를 알려주지 않기 위해 결과와 상관없이 같은 문구를 보여줍니다.
        <p className="mt-4 text-sm leading-relaxed text-muted">가입된 이메일이라면 재설정 링크를 보냈어요. 메일함을 확인해 주세요.</p>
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
