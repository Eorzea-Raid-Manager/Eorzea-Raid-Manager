// 캘린더 구독 주소(/cal/<토큰>.ics)를 처리합니다. 로그인 없이 토큰만으로 내 일정을 .ics로 돌려줍니다.
// DB에는 anon 키로 get_calendar_feed 함수만 호출합니다. (service_role 키는 쓰지 않습니다)
/* eslint-disable @typescript-eslint/no-explicit-any */

type Ev = { id: string; title: string; party: string; start_at: string; end_at: string; cancelled: boolean; goal: string | null; my_status: string; url_path: string }

const STATUS: Record<string, string> = { AVAILABLE: '참석', PARTIAL: '부분 참석', UNAVAILABLE: '불참', PENDING: '미응답' }
const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const esc = (t: string) => t.replace(/[\;,]/g, (c) => `\\${c}`).replace(/\r?\n/g, '\\n')

function fold(line: string) {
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

export function buildFeed(events: Ev[], origin: string, now = new Date()) {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Eorzea Raid Manager//KO', 'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:에오르제아 공대 일정', 'REFRESH-INTERVAL;VALUE=DURATION:PT6H', 'X-PUBLISHED-TTL:PT6H']
  for (const e of events) {
    const desc = [`${e.party} · 내 응답: ${STATUS[e.my_status] ?? e.my_status}`, e.goal].filter(Boolean).join('\n')
    lines.push('BEGIN:VEVENT', `UID:${e.id}@eorzea-raid-manager`, `DTSTAMP:${stamp(now.toISOString())}`,
      `DTSTART:${stamp(e.start_at)}`, `DTEND:${stamp(e.end_at)}`,
      `SUMMARY:${esc((e.cancelled ? '[취소] ' : '') + e.title)}`, `DESCRIPTION:${esc(desc)}`,
      `URL:${origin}${e.url_path}`, `STATUS:${e.cancelled ? 'CANCELLED' : 'CONFIRMED'}`, 'END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  return lines.map(fold).join('\r\n') + '\r\n'
}

export default async function handler(req: any, res: any) {
  const token = String(req.query?.t ?? '')
  const base = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY
  if (!/^[0-9a-f]{64}$/.test(token) || !base || !key) { res.status(404).send('Not found'); return }

  const r = await fetch(`${base}/rest/v1/rpc/get_calendar_feed`, {
    method: 'POST',
    headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ p_token: token }),
  })
  if (!r.ok) { res.status(404).send('Not found'); return }
  const events = (await r.json()) as Ev[]

  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
  res.setHeader('Content-Type', 'text/calendar; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=600')
  res.setHeader('X-Robots-Tag', 'noindex')
  res.status(200).send(buildFeed(events, host ? `https://${host}` : ''))
}
