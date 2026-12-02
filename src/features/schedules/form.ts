import { addDays, dayKey, isoToKstInput, isoWeekday, kstInputToIso } from '@/lib/schedule'
import { formatSeoul } from '@/lib/time'
import type { PartyType, RecurrenceRule, Schedule } from '@/types/db'
import type { RepeatInput, ScheduleInput } from './api'

export type ScheduleFormValues = {
  title: string
  content_type: PartyType
  date: string // YYYY-MM-DD (KST)
  startTime: string // HH:mm
  endTime: string // HH:mm, 시작보다 이르거나 같으면 다음 날로 봄
  goal: string
  description: string
  reference_url: string
  deadline: string // YYYY-MM-DDTHH:mm, 비우면 마감 없음 (반복이 아닐 때)
  repeatRule: '' | RecurrenceRule
  weekdays: number[] // ISO 1(월)~7(일)
  repeatUntil: string // YYYY-MM-DD, 비우면 계속
  deadlineHoursBefore: string // 반복일 때 "시작 N시간 전 마감", 비우면 없음
}

export type FormErrors = Partial<Record<keyof ScheduleFormValues, string>>

export function emptyValues(type: PartyType, date: string): ScheduleFormValues {
  return {
    title: '', content_type: type, date, startTime: '20:00', endTime: '23:00', goal: '', description: '',
    reference_url: '', deadline: '', repeatRule: '', weekdays: [isoWeekday(date)], repeatUntil: '', deadlineHoursBefore: '',
  }
}

export function valuesFromSchedule(s: Schedule): ScheduleFormValues {
  const start = isoToKstInput(s.start_at)
  return {
    title: s.title, content_type: s.content_type, date: start.slice(0, 10), startTime: start.slice(11),
    endTime: isoToKstInput(s.end_at).slice(11), goal: s.goal ?? '', description: s.description ?? '',
    reference_url: s.reference_url ?? '', deadline: s.attendance_deadline ? isoToKstInput(s.attendance_deadline) : '',
    repeatRule: '', weekdays: [isoWeekday(start.slice(0, 10))], repeatUntil: '', deadlineHoursBefore: '',
  }
}

function range(v: ScheduleFormValues) {
  const start = kstInputToIso(`${v.date}T${v.startTime}`)
  const endDate = v.endTime > v.startTime ? v.date : addDays(v.date, 1)
  return { start, end: kstInputToIso(`${endDate}T${v.endTime}`) }
}

export function validate(v: ScheduleFormValues, opts: { editing: boolean }): FormErrors {
  const e: FormErrors = {}
  if (!v.title.trim()) e.title = '제목을 입력해 주세요.'
  else if (v.title.trim().length > 60) e.title = '제목은 60자 이하로 입력해 주세요.'
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v.date)) e.date = '날짜를 선택해 주세요.'
  if (!v.startTime) e.startTime = '시작 시각을 입력해 주세요.'
  if (!v.endTime) e.endTime = '종료 시각을 입력해 주세요.'
  if (v.endTime && v.startTime && v.endTime === v.startTime) e.endTime = '시작과 종료 시각이 같아요.'
  if (v.goal.length > 200) e.goal = '목표는 200자 이하로 입력해 주세요.'
  if (v.description.length > 2000) e.description = '설명은 2000자 이하로 입력해 주세요.'
  if (v.reference_url.trim() && !/^https?:\/\/\S+$/i.test(v.reference_url.trim())) e.reference_url = 'http:// 또는 https:// 로 시작하는 주소를 입력해 주세요.'
  if (v.reference_url.length > 500) e.reference_url = '주소는 500자 이하로 입력해 주세요.'

  if (v.deadline && !e.date && !e.startTime && kstInputToIso(v.deadline) > kstInputToIso(`${v.date}T${v.startTime}`)) {
    e.deadline = '참석 마감은 일정 시작보다 앞이어야 해요.'
  }

  if (!opts.editing && v.repeatRule) {
    if (v.weekdays.length === 0) e.weekdays = '반복할 요일을 하나 이상 선택해 주세요.'
    if (v.repeatUntil) {
      if (!e.date && v.repeatUntil < v.date) e.repeatUntil = '종료일은 시작일 이후여야 해요.'
      else if (!e.date && v.repeatUntil > addDays(v.date, 180)) e.repeatUntil = '반복은 최대 180일까지 설정할 수 있어요.'
    }
    if (v.deadlineHoursBefore) {
      const n = Number(v.deadlineHoursBefore)
      if (!Number.isInteger(n) || n < 1 || n > 720) e.deadlineHoursBefore = '1~720 사이 정수로 입력해 주세요.'
    }
  }
  return e
}

export function toInput(v: ScheduleFormValues): ScheduleInput {
  const { start, end } = range(v)
  return {
    title: v.title.trim(), content_type: v.content_type, start_at: start, end_at: end,
    goal: v.goal, description: v.description, reference_url: v.reference_url,
    attendance_deadline: v.deadline ? kstInputToIso(v.deadline) : null,
  }
}

export function toRepeat(v: ScheduleFormValues): RepeatInput | null {
  if (!v.repeatRule) return null
  return {
    rule: v.repeatRule, weekdays: [...v.weekdays].sort(),
    until: v.repeatUntil || null,
    deadlineHoursBefore: v.deadlineHoursBefore ? Number(v.deadlineHoursBefore) : null,
  }
}

/** 시작 시각 표시 (예: 2030-01-07 20:00) */
export const startLabel = (iso: string) => formatSeoul(iso, 'yyyy-MM-dd HH:mm')
export const sameDay = (a: string, b: string) => dayKey(a) === dayKey(b)
