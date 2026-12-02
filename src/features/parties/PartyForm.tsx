import { useUnsavedGuard } from '@/lib/useUnsavedGuard'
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
  /** 실패했으면 false를 돌려 주세요. 성공하면 폼의 '변경됨' 상태를 초기화합니다. */
  onSubmit: (values: PartyFormValues) => Promise<void | boolean>
}

/** 공대 생성·설정 수정에서 함께 쓰는 폼 */
export function PartyForm({ defaults, jobs, slots, submitLabel, onSubmit }: Props) {
  const { register, control, handleSubmit, reset, formState: { errors, isSubmitting, isDirty } } = useForm<PartyFormValues>({
    resolver: zodResolver(partySchema),
    defaultValues: defaults,
  })
  useUnsavedGuard(isDirty && !isSubmitting)
  const submit = handleSubmit(async (values) => {
    if ((await onSubmit(values)) !== false) reset(values)
  })

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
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
        <Controller control={control} name="active_slots" render={({ field }) => {
          const all = slots.map((s) => s.code)
          const allOn = all.length > 0 && all.every((c) => field.value.includes(c))
          const link = 'min-h-9 cursor-pointer px-1 text-xs text-muted underline-offset-2 hover:text-gold hover:underline'
          return (
            <div className="flex flex-col gap-3">
              <div className="flex gap-3">
                <button type="button" className={link} disabled={allOn} onClick={() => field.onChange(all)}>전체 선택</button>
                <button type="button" className={link} disabled={field.value.length === 0} onClick={() => field.onChange([])}>전체 해제</button>
              </div>
              <div className="flex flex-wrap gap-x-6">
                {slots.map((s) => (
                  <Checkbox key={s.code} label={s.label_ko} checked={field.value.includes(s.code)}
                    onChange={(e) => field.onChange(e.target.checked ? [...field.value, s.code] : field.value.filter((c) => c !== s.code))} />
                ))}
              </div>
            </div>
          )
        }} />
      </fieldset>

      <fieldset className="flex flex-col gap-3">
        <legend className="mb-1 text-sm font-medium">모집 직업</legend>
        <Controller control={control} name="recruiting_jobs" render={({ field }) => {
          const all = jobs.map((j) => j.code)
          const allOn = all.length > 0 && all.every((c) => field.value.includes(c))
          const link = 'min-h-9 cursor-pointer px-1 text-xs text-muted underline-offset-2 hover:text-gold hover:underline'
          return (
            <div className="flex flex-col gap-3">
              <div className="flex gap-3">
                <button type="button" className={link} disabled={allOn} onClick={() => field.onChange(all)}>전체 선택</button>
                <button type="button" className={link} disabled={field.value.length === 0} onClick={() => field.onChange([])}>전체 해제</button>
              </div>
              {JOB_ROLES.map((role) => {
                const codes = jobs.filter((j) => j.role === role).map((j) => j.code)
                const roleOn = codes.length > 0 && codes.every((c) => field.value.includes(c))
                return (
                  <div key={role} className="flex flex-wrap items-center gap-x-5 gap-y-1">
                    <span className="flex w-32 shrink-0 items-center gap-2 text-xs text-muted">
                      {JOB_ROLE_LABEL[role]}
                      <button type="button" className={link} aria-label={`${JOB_ROLE_LABEL[role]} ${roleOn ? '전체 해제' : '전체 선택'}`}
                        onClick={() => field.onChange(roleOn ? field.value.filter((c) => !codes.includes(c)) : [...new Set([...field.value, ...codes])])}>
                        {roleOn ? '해제' : '전체'}
                      </button>
                    </span>
                    {jobs.filter((j) => j.role === role).map((j) => (
                      <Checkbox key={j.code} label={j.name_ko} checked={field.value.includes(j.code)}
                        onChange={(e) => field.onChange(e.target.checked ? [...field.value, j.code] : field.value.filter((c) => c !== j.code))} />
                    ))}
                  </div>
                )
              })}
            </div>
          )
        }} />
      </fieldset>

      <div className="flex flex-col gap-1">
        <Checkbox label="공개 공대로 등록 (공대 찾기에 노출)" {...register('is_public')} />
        <p className="pl-6.5 text-xs text-muted">공개해도 공대원 정보와 디스코드 링크는 가입 신청 전에 보이지 않아요.</p>
      </div>

      <div><Button type="submit" loading={isSubmitting}>{submitLabel}</Button></div>
    </form>
  )
}
