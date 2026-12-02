// 일정을 .ics(iCalendar) 파일로 내보냅니다. 서버 없이 브라우저에서 만들어 내려받습니다.
export type IcsEvent = {
  id: string
  title: string
  start: string
  end: string
  description?: string | null
  location?: string | null
  cancelled?: boolean
}

const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')

/** RFC 5545 텍스트 이스케이프 */
export function escapeIcs(text: string) {
  return text.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')
}

/** 75바이트 제한에 맞춰 줄을 접습니다. (UTF-8 문자 경계를 지킵니다) */
export function foldLine(line: string) {
  const enc = new TextEncoder()
  if (enc.encode(line).length <= 75) return line
  const parts: string[] = []
  let cur = ''
  let bytes = 0
  for (const ch of line) {
    const n = enc.encode(ch).length
    if (bytes + n > (parts.length === 0 ? 75 : 74)) { parts.push(cur); cur = ''; bytes = 0 }
    cur += ch
    bytes += n
  }
  parts.push(cur)
  return parts.join('\r\n ')
}

export function buildIcs(events: IcsEvent[], calName = '에오르제아 레이드 매니저', now = new Date()) {
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Eorzea Raid Manager//KO', 'CALSCALE:GREGORIAN',
    `X-WR-CALNAME:${escapeIcs(calName)}`,
  ]
  for (const e of events) {
    lines.push(
      'BEGIN:VEVENT',
      `UID:${e.id}@eorzea-raid-manager`,
      `DTSTAMP:${stamp(now.toISOString())}`,
      `DTSTART:${stamp(e.start)}`,
      `DTEND:${stamp(e.end)}`,
      `SUMMARY:${escapeIcs((e.cancelled ? '[취소] ' : '') + e.title)}`,
    )
    if (e.description) lines.push(`DESCRIPTION:${escapeIcs(e.description)}`)
    if (e.location) lines.push(`LOCATION:${escapeIcs(e.location)}`)
    lines.push(`STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(foldLine).join('\r\n') + '\r\n'
}

export function downloadIcs(filename: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: 'text/calendar;charset=utf-8' }))
  const a = document.createElement('a')
  a.href = url
  a.download = filename.endsWith('.ics') ? filename : `${filename}.ics`
  document.body.appendChild(a)
  a.click()
  a.remove()
  URL.revokeObjectURL(url)
}
