import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useNavigate } from 'react-router'
import { Button } from '@/components/ui/Button'
import { TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { toUserMessage } from '@/lib/errors'
import { supabase } from '@/lib/supabase'
import { updatePasswordSchema, type UpdatePasswordValues } from './schemas'

/** 재설정 메일의 링크로 들어온 사용자가 새 비밀번호를 정하는 화면 */
export function UpdatePasswordPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const [serverError, setServerError] = useState<string | null>(null)
  const { register, handleSubmit, formState: { errors, isSubmitting } } = useForm<UpdatePasswordValues>({ resolver: zodResolver(updatePasswordSchema) })

  const onSubmit = handleSubmit(async ({ password }) => {
    setServerError(null)
    const { error } = await supabase.auth.updateUser({ password })
    if (error) return setServerError(toUserMessage(error))
    toast.success('비밀번호를 바꿨어요.')
    navigate('/', { replace: true })
  })

  return (
    <div className="mx-auto w-full max-w-sm px-5 py-16">
      <h1 className="text-2xl font-bold">새 비밀번호 설정</h1>
      <form onSubmit={onSubmit} noValidate className="mt-6 flex flex-col gap-4">
        <TextInput label="새 비밀번호" type="password" autoComplete="new-password" hint="8자 이상" error={errors.password?.message} {...register('password')} />
        <TextInput label="새 비밀번호 확인" type="password" autoComplete="new-password" error={errors.passwordConfirm?.message} {...register('passwordConfirm')} />
        {serverError && <p role="alert" className="text-sm text-danger">{serverError}</p>}
        <Button type="submit" loading={isSubmitting}>비밀번호 바꾸기</Button>
      </form>
    </div>
  )
}
