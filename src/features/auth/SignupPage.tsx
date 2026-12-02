import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Fields'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { signupSchema, type SignupValues } from './schemas'

export function SignupPage() {
  const [serverError, setServerError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<SignupValues>({ resolver: zodResolver(signupSchema) })

  const onSubmit = handleSubmit(async ({ nickname, email, password }) => {
    setServerError(null)
    const { data, error } = await supabase.auth.signUp({
      email,
      password,
      options: { data: { nickname }, emailRedirectTo: `${window.location.origin}/login` },
    })
    if (error) return setServerError(toUserMessage(error))
    // 이메일 인증을 켜 둔 프로젝트는 세션이 없으므로 안내 문구를 보여줍니다.
    if (!data.session) setSentTo(email)
  })

  if (sentTo) {
    return (
      <>
        <h1 className="text-2xl font-bold">메일을 확인해 주세요</h1>
        <p className="mt-4 text-sm leading-relaxed text-muted">
          <span className="text-ink">{sentTo}</span> 로 인증 메일을 보냈어요. 메일의 링크를 누르면 가입이 완료돼요.
        </p>
        <p className="mt-6 text-sm"><Link to="/login">로그인 화면으로</Link></p>
      </>
    )
  }

  return (
    <>
      <h1 className="text-2xl font-bold">회원가입</h1>
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <TextInput label="닉네임" autoComplete="nickname" hint="2~20자, 공대원에게 보이는 이름이에요." error={errors.nickname?.message} {...register('nickname')} />
        <TextInput label="이메일" type="email" autoComplete="email" error={errors.email?.message} {...register('email')} />
        <TextInput label="비밀번호" type="password" autoComplete="new-password" hint="8자 이상" error={errors.password?.message} {...register('password')} />
        <TextInput label="비밀번호 확인" type="password" autoComplete="new-password" error={errors.passwordConfirm?.message} {...register('passwordConfirm')} />
        {serverError && <p role="alert" className="text-sm text-danger">{serverError}</p>}
        <Button type="submit" loading={isSubmitting}>가입하기</Button>
      </form>
      <p className="mt-6 text-sm text-muted">이미 계정이 있나요? <Link to="/login">로그인</Link></p>
    </>
  )
}
