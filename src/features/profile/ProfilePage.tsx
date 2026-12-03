import { useRef } from 'react'
import { useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { z } from 'zod'
import { Avatar } from '@/components/common/Avatar'
import { JobIcon } from '@/components/common/JobIcon'
import { PageHeader } from '@/components/common/PageHeader'
import { ErrorNotice, LoadingBlock } from '@/components/common/States'
import { Button } from '@/components/ui/Button'
import { SelectInput, TextArea, TextInput } from '@/components/ui/Fields'
import { useToast } from '@/components/ui/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useJobs } from '@/features/parties/api'
import { toUserMessage } from '@/lib/errors'
import { useProfile, useUpdateProfile, useUploadAvatar } from './api'

const schema = z.object({
  nickname: z.string().trim().min(2, '닉네임은 2자 이상이에요.').max(20, '닉네임은 20자 이하예요.'),
  character_name: z.string().trim().max(40, '40자 이하로 입력해 주세요.'),
  home_world: z.string().trim().max(20, '20자 이하로 입력해 주세요.'),
  data_center: z.string().trim().max(20, '20자 이하로 입력해 주세요.'),
  main_job: z.string(),
  intro: z.string().trim().max(500, '500자 이하로 입력해 주세요.'),
})
type Values = z.infer<typeof schema>

export function ProfilePage() {
  const { user } = useAuth()
  const profile = useProfile(user!.id)
  if (profile.isLoading) return <LoadingBlock />
  if (profile.isError || !profile.data) return <ErrorNotice error={profile.error} onRetry={() => profile.refetch()} />
  return <ProfileEditor userId={user!.id} profile={profile.data} />
}

function ProfileEditor({ userId, profile }: { userId: string; profile: NonNullable<ReturnType<typeof useProfile>['data']> }) {
  const toast = useToast()
  const jobs = useJobs()
  const update = useUpdateProfile(userId)
  const upload = useUploadAvatar(userId, profile.avatar_path)
  const fileRef = useRef<HTMLInputElement>(null)

  const { register, handleSubmit, control, formState: { errors, isSubmitting } } = useForm<Values>({
    resolver: zodResolver(schema),
    defaultValues: {
      nickname: profile.nickname, character_name: profile.character_name ?? '', home_world: profile.home_world ?? '',
      data_center: profile.data_center ?? '', main_job: profile.main_job ?? '', intro: profile.intro ?? '',
    },
  })

  const mainJob = useWatch({ control, name: 'main_job' })

  const onSubmit = handleSubmit(async (v) => {
    try {
      await update.mutateAsync({
        nickname: v.nickname, character_name: v.character_name || null, home_world: v.home_world || null,
        data_center: v.data_center || null, main_job: v.main_job || null, intro: v.intro || null,
      })
      toast.success('프로필을 저장했어요.')
    } catch (e) { toast.error(toUserMessage(e)) }
  })

  return (
    <div className="flex max-w-2xl flex-col gap-8">
      <PageHeader title="내 프로필" description="공대원에게 보이는 정보예요." />

      <div className="flex items-center gap-4">
        <Avatar name={profile.nickname} path={profile.avatar_path} size={72} />
        <div>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" aria-label="프로필 이미지 선택"
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try { await upload.mutateAsync(file); toast.success('프로필 이미지를 바꿨어요.') }
              catch (err) { toast.error(err instanceof Error && /이미지/.test(err.message) ? err.message : toUserMessage(err)) }
            }} />
          <Button variant="secondary" size="sm" loading={upload.isPending} onClick={() => fileRef.current?.click()}>이미지 변경</Button>
          <p className="mt-1.5 text-xs text-muted">PNG, JPG, WEBP · 2MB 이하</p>
        </div>
      </div>

      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
        <TextInput label="닉네임" error={errors.nickname?.message} {...register('nickname')} />
        <div className="grid gap-4 sm:grid-cols-3">
          <TextInput label="FFXIV 캐릭터명" error={errors.character_name?.message} {...register('character_name')} />
          <TextInput label="서버" placeholder="예: 카벙클" error={errors.home_world?.message} {...register('home_world')} />
          <TextInput label="데이터센터" placeholder="예: 모그리" error={errors.data_center?.message} {...register('data_center')} />
        </div>
        <SelectInput label="주 직업" error={errors.main_job?.message} adornment={mainJob ? <JobIcon job={jobs.data?.find((j) => j.code === mainJob)} code={mainJob} size={18} /> : undefined} {...register('main_job')}>
          <option value="">선택 안 함</option>
          {jobs.data?.map((j) => <option key={j.code} value={j.code}>{j.name_ko}</option>)}
        </SelectInput>
        <TextArea label="자기소개" error={errors.intro?.message} {...register('intro')} />
        <div><Button type="submit" loading={isSubmitting}>저장</Button></div>
      </form>
    </div>
  )
}
