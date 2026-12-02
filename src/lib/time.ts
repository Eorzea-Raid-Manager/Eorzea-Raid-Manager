import { formatInTimeZone } from 'date-fns-tz'

/** 모든 시간은 DB에 timestamptz로 저장하고, 화면에서는 항상 서울 기준으로 표시합니다. */
export const SERVICE_TIME_ZONE = 'Asia/Seoul'

export function formatSeoul(value: string | Date, pattern = 'yyyy-MM-dd HH:mm') {
  return formatInTimeZone(value, SERVICE_TIME_ZONE, pattern)
}
