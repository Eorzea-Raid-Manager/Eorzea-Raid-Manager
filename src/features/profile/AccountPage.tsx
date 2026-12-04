import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { PageHeader } from '@/components/common/PageHeader'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useProfile } from './api'
import { DeleteAccount } from './DeleteAccount'
import { DiscordDmSettings } from '@/features/notifications/discordDm'
import { NotificationPrefs } from '@/features/notifications/prefs'
import { hasPasswordLogin, PROVIDER_LABEL } from '@/features/auth/consent'
import { updatePasswordSchema, type UpdatePasswordValues } from '@/features/auth/schemas'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'

export function AccountPage() {
  const { user } = useAuth()
  const profile = useProfile(user!.id)
  const toast = useToast()
  const passwordLogin = hasPasswordLogin(user)
  const [serverError, setServerError] = useState<string | null>(null)
  const { register, handleSubmit, reset, formState: { errors, isSubmitting } } = useForm<UpdatePasswordValues>({ resolver: zodResolver(updatePasswordSchema) })

  const onSubmit = handleSubmit(async ({ password }) => {
    setServerError(null)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return setServerError(toUserMessage(error))
    toast.success('비밀번호를 바꿨어요.')
    reset()
  })

  return (
    <div className="flex max-w-xl flex-col gap-10">
      <PageHeader title="계정 설정" />

      <section aria-labelledby="email-title">
        <h2 id="email-title" className="text-lg font-bold">로그인 정보</h2>
        {passwordLogin ? (
          <>
            <p className="mt-2 text-sm text-muted">이메일</p>
            <p className="text-sm">{user?.email}</p>
          </>
        ) : (
          <p className="mt-2 text-sm leading-relaxed text-muted">
            {PROVIDER_LABEL[String(user?.app_metadata?.provider)] ?? '소셜'} 계정으로 로그인 중이에요. 이메일과 비밀번호는 저장하지 않아요.
            이 계정을 잃으면 이 앱의 계정도 쓸 수 없으니, 카카오 계정을 잘 관리해 주세요.
          </p>
        )}
      </section>

      {passwordLogin && (
      <section aria-labelledby="pw-title" className="border-t border-elevated pt-8">
        <h2 id="pw-title" className="text-lg font-bold">비밀번호 변경</h2>
        <form onSubmit={onSubmit} noValidate className="mt-4 flex flex-col gap-4">
          <TextInput label="새 비밀번호" type="password" autoComplete="new-password" hint="8자 이상" error={errors.password?.message} {...register('password')} />
          <TextInput label="새 비밀번호 확인" type="password" autoComplete="new-password" error={errors.passwordConfirm?.message} {...register('passwordConfirm')} />
          {serverError && <p role="alert" className="text-sm text-danger">{serverError}</p>}
          <div><Button type="submit" loading={isSubmitting}>비밀번호 바꾸기</Button></div>
        </form>
      </section>
      )}

      <NotificationPrefs userId={user!.id} />
      <DiscordDmSettings userId={user!.id} />

      <section aria-labelledby="out-title" className="border-t border-elevated pt-8">
        <h2 id="out-title" className="text-lg font-bold">로그아웃</h2>
        <div className="mt-4"><Button variant="secondary" onClick={() => supabase.auth.signOut()}>로그아웃</Button></div>
      </section>

      {profile.data && <DeleteAccount nickname={profile.data.nickname} />}
    </div>
  )
}
