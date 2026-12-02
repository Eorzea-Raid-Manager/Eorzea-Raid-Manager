import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { Button } from '@/components/ui/Button'
import { Checkbox, SelectInput, TextArea, TextInput } from '@/components/ui/Fields'
import { JOB_ROLES, JOB_ROLE_LABEL, PARTY_TYPES, PARTY_TYPE_LABEL } from '@/lib/labels'
import type { Job, TimeSlot } from '@/types/db'
import { partySchema, type PartyFormValues } from './schemas'

export const EMPTY_PARTY: PartyFormValues = {
  name: '', intro: '', type: 'SAVAGE', max_members: 8, recruit_status: 'OPEN', is_public: false,
  discord_invite_url: '', recruiting_jobs: [], active_slots: [], regular_schedule_note: '',
}

type Props = {
  defaults: PartyFormValues
  jobs: Job[]
  slots: TimeSlot[]
  submitLabel: string
  onSubmit: (values: PartyFormValues) => Promise<void>
}

/** 공대 생성·설정 수정에서 함께 쓰는 폼 */
export function PartyForm({ defaults, jobs, slots, submitLabel, onSubmit }: Props) {
  const { register, control, handleSubmit, formState: { errors, isSubmitting } } = useForm<PartyFormValues>({
    resolver: zodResolver(partySchema),
    defaultValues: defaults,
  })

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="flex flex-col gap-6">
      <TextInput label="공대 이름" error={errors.name?.message} {...register('name')} />
      <TextArea label="공대 소개" hint="공대 분위기, 진행 방식, 규칙을 적어 주세요." error={errors.intro?.message} {...register('intro')} />

      <div className="grid gap-4 sm:grid-cols-3">
        <SelectInput label="공대 유형" error={errors.type?.message} {...register('type')}>
          {PARTY_TYPES.map((t) => <option key={t} value={t}>{PARTY_TYPE_LABEL[t]}</option>)}
        </SelectInput>
        <TextInput label="최대 인원" type="number" inputMode="numeric" min={2} max={48} error={errors.max_members?.message}
          {...register('max_members', { valueAsNumber: true })} />
        <SelectInput label="모집 상태" error={errors.recruit_status?.message} {...register('recruit_status')}>
          <option value="OPEN">모집 중</option>
          <option value="CLOSED">모집 마감</option>
        </SelectInput>
      </div>

      <TextInput label="정기 레이드 일정 (표시용 문구)" placeholder="예: 매주 화·토 21:00" error={errors.regular_schedule_note?.message}
        hint="실제 반복 일정은 스케줄 기능에서 등록해요." {...register('regular_schedule_note')} />
      <TextInput label="디스코드 서버 초대 링크 (선택)" placeholder="https://discord.gg/..." error={errors.discord_invite_url?.message}
        hint="공대원에게만 보여요. 알림용 웹훅 주소와는 별개예요." {...register('discord_invite_url')} />

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">활동 시간대 (서울 기준)</legend>
        <Controller control={control} name="active_slots" render={({ field }) => (
          <div className="flex flex-wrap gap-x-6">
            {slots.map((s) => (
              <Checkbox key={s.code} label={s.label_ko} checked={field.value.includes(s.code)}
                onChange={(e) => field.onChange(e.target.checked ? [...field.value, s.code] : field.value.filter((c) => c !== s.code))} />
            ))}
          </div>
        )} />
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">모집 직업</legend>
        <Controller control={control} name="recruiting_jobs" render={({ field }) => (
          <div className="flex flex-col gap-3">
            {JOB_ROLES.map((role) => (
              <div key={role} className="flex flex-wrap items-center gap-x-5 gap-y-1">
                <span className="w-32 shrink-0 text-xs text-muted">{JOB_ROLE_LABEL[role]}</span>
                {jobs.filter((j) => j.role === role).map((j) => (
                  <Checkbox key={j.code} label={j.name_ko} checked={field.value.includes(j.code)}
                    onChange={(e) => field.onChange(e.target.checked ? [...field.value, j.code] : field.value.filter((c) => c !== j.code))} />
                ))}
              </div>
            ))}
          </div>
        )} />
      </fieldset>

      <div className="flex flex-col gap-1">
        <Checkbox label="공개 공대로 등록 (공대 찾기에 노출)" {...register('is_public')} />
        <p className="pl-6.5 text-xs text-muted">공개해도 공대원 정보와 디스코드 링크는 가입 신청 전에 보이지 않아요.</p>
      </div>

      <div><Button type="submit" loading={isSubmitting}>{submitLabel}</Button></div>
    </form>
  )
}
