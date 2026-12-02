import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Fields'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { loginSchema, type LoginValues } from './schemas'

export function LoginPage() {
  const [serverError, setServerError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<LoginValues>({ resolver: zodResolver(loginSchema) })

  const onSubmit = handleSubmit(async (values) => {
    setServerError(null)
    const { error } = await supabase.auth.signInWithPassword(values)
    if (error) setServerError(toUserMessage(error))
    // 성공하면 세션 변경을 감지해 PublicOnly가 원래 가려던 화면으로 이동시킵니다.
  })

  return (
    <>
      <h1 className="text-2xl font-bold">로그인</h1>
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <TextInput label="이메일" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <TextInput label="비밀번호" type="password" autoComplete="current-password" error={errors.password?.message} {...register('password')} />
        {serverError && <p role="alert" className="text-sm text-danger">{serverError}</p>}
        <Button type="submit" loading={isSubmitting}>로그인</Button>
      </form>
      <div className="mt-6 flex justify-between text-sm">
        <Link to="/signup">회원가입</Link>
        <Link to="/reset-password">비밀번호를 잊으셨나요?</Link>
      </div>
    </>
  )
}
