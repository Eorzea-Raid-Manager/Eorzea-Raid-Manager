import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Link } from 'react-router'
import { Button } from '@/components/ui/Button'
import { Checkbox, TextInput } from '@/components/ui/Fields'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { checkEmailAvailable } from './emailCheck'
import { ResendVerification } from './ResendVerification'
import { suggestEmail } from './emailTypo'
import { KakaoLoginButton, OrDivider } from './KakaoLoginButton'
import { signupSchema, type SignupValues } from './schemas'

type MailCheck =
  | { state: 'idle' | 'checking' }
  | { state: 'ok' | 'taken'; email: string }
  | { state: 'error'; message: string }

function MailCheckNote({ check }: { check: MailCheck }) {
  if (check.state === 'ok') return <p role="status" className="text-xs text-ok">사용할 수 있는 이메일이에요.</p>
  if (check.state === 'taken') {
    return (
      <p role="alert" className="text-xs text-danger">
        이미 가입된 이메일이에요. <Link to="/login">로그인</Link>하거나 <Link to="/reset-password">비밀번호를 재설정</Link>해 보세요.
      </p>
    )
  }
  if (check.state === 'error') return <p role="alert" className="text-xs text-danger">{check.message}</p>
  return null
}

export function SignupPage() {
  const [serverError, setServerError] = useState<string | null>(null)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [mailCheck, setMailCheck] = useState<MailCheck>({ state: 'idle' })
  const { register, handleSubmit, getValues, setValue, trigger, formState: { errors, isSubmitting } } = useForm<SignupValues>({ resolver: zodResolver(signupSchema) })
  const [suggestion, setSuggestion] = useState<string | null>(null)
  const emailField = register('email', {
    onChange: () => { setMailCheck({ state: 'idle' }); setSuggestion(null) },
    onBlur: () => setSuggestion(suggestEmail(getValues('email'))),
  })

  /** 형식이 맞는 이메일만 서버에 물어봅니다. 결과는 입력한 이메일과 함께 기억합니다. */
  const runCheck = async (): Promise<boolean | null> => {
    if (!(await trigger('email'))) return null
    const email = getValues('email').trim()
    setMailCheck({ state: 'checking' })
    try {
      const ok = await checkEmailAvailable(email)
      setMailCheck({ state: ok ? 'ok' : 'taken', email })
      return ok
    } catch (e) {
      setMailCheck({ state: 'error', message: toUserMessage(e) })
      return null
    }
  }

  const onSubmit = handleSubmit(async ({ nickname, email, password }) => {
    setServerError(null)
    // 중복 확인을 하지 않았거나 이메일을 바꿨다면 가입 전에 한 번 더 확인합니다.
    const checked = mailCheck.state === 'ok' && mailCheck.email === email.trim() ? true : await runCheck()
    if (checked !== true) return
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
        <div className="mt-5"><ResendVerification email={sentTo} /></div>
        <p className="mt-6 text-sm"><Link to="/login">로그인 화면으로</Link></p>
      </>
    )
  }

  return (
    <>
      <h1 className="text-2xl font-bold">회원가입</h1>
      <div className="mt-6"><KakaoLoginButton /><OrDivider /></div>
      <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-4">
        <TextInput label="닉네임" autoComplete="nickname" hint="2~20자, 공대원에게 보이는 이름이에요." error={errors.nickname?.message} {...register('nickname')} />
        <div className="flex flex-col gap-1.5">
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <TextInput label="이메일" type="email" autoComplete="email" error={errors.email?.message} {...emailField} />
            </div>
            <Button variant="secondary" loading={mailCheck.state === 'checking'} onClick={runCheck} className="mt-[1.625rem] shrink-0">중복 확인</Button>
          </div>
          {suggestion && (
            <p role="status" className="text-xs text-warn">
              혹시 <strong>{suggestion}</strong> 아닌가요?{' '}
              <button type="button" className="cursor-pointer underline" onClick={() => {
                setValue('email', suggestion, { shouldValidate: true }); setSuggestion(null); setMailCheck({ state: 'idle' })
              }}>이 주소로 고치기</button>
            </p>
          )}
          <MailCheckNote check={mailCheck} />
        </div>
        <TextInput label="비밀번호" type="password" autoComplete="new-password" hint="8자 이상" error={errors.password?.message} {...register('password')} />
        <TextInput label="비밀번호 확인" type="password" autoComplete="new-password" error={errors.passwordConfirm?.message} {...register('passwordConfirm')} />
        <div className="flex flex-col gap-1.5">
          <Checkbox label={<><Link to="/terms" target="_blank">이용약관</Link>과 <Link to="/privacy" target="_blank">개인정보 처리방침</Link>에 동의해요.</>} {...register('agree')} />
          {errors.agree && <p role="alert" className="text-xs text-danger">{errors.agree.message}</p>}
        </div>
        {serverError && <p role="alert" className="text-sm text-danger">{serverError}</p>}
        <Button type="submit" loading={isSubmitting}>가입하기</Button>
      </form>
      <p className="mt-6 text-sm text-muted">이미 계정이 있나요? <Link to="/login">로그인</Link></p>
    </>
  )
}
