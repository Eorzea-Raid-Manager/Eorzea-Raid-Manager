// 디스코드·카카오톡·슬랙 같은 링크 미리보기 봇이 /invite/<토큰>을 열면 이 함수가 대신 응답합니다.
// 사람이 여는 링크는 그대로 앱으로 갑니다. (vercel.json의 user-agent 조건)
/* eslint-disable @typescript-eslint/no-explicit-any */

const TYPE: Record<string, string> = { EXTREME: '극만신', SAVAGE: '영식', ULTIMATE: '절', UNREAL: '환상', OTHER: '기타' }
const escHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)

export default async function handler(req: any, res: any) {
  const token = String(req.query?.token ?? '')
  const base = process.env.VITE_SUPABASE_URL ?? process.env.SUPABASE_URL
  const key = process.env.VITE_SUPABASE_ANON_KEY ?? process.env.SUPABASE_ANON_KEY
  const host = String(req.headers['x-forwarded-host'] ?? req.headers.host ?? '')
  const origin = host ? `https://${host}` : ''

  let title = '공대 초대 링크 · Eorzea Raid Manager'
  let desc = '파이널판타지14 공대 일정·참석·로스터 관리. 로그인 후 가입을 신청할 수 있어요.'

  if (/^[A-Za-z0-9_-]{8,128}$/.test(token) && base && key) {
    try {
      const r = await fetch(`${base}/rest/v1/rpc/invite_og`, {
        method: 'POST',
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ p_token: token }),
      })
      const rows = r.ok ? ((await r.json()) as Array<{ name: string; type: string; member_count: number; max_members: number }>) : []
      if (rows[0]) {
        const p = rows[0]
        title = `${p.name} 공대에 초대받았어요`
        desc = `${TYPE[p.type] ?? p.type} · ${p.member_count}/${p.max_members}명 · 로그인 후 가입을 신청할 수 있어요.`
      }
    } catch { /* 기본 문구로 응답합니다 */ }
  }

  const html = `<!doctype html><html lang="ko"><head><meta charset="utf-8"><title>${escHtml(title)}</title>
<meta name="description" content="${escHtml(desc)}">
<meta property="og:type" content="website"><meta property="og:site_name" content="Eorzea Raid Manager"><meta property="og:locale" content="ko_KR">
<meta property="og:title" content="${escHtml(title)}"><meta property="og:description" content="${escHtml(desc)}">
<meta property="og:image" content="${origin}/og.png"><meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">
<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escHtml(title)}"><meta name="twitter:description" content="${escHtml(desc)}">
<meta name="robots" content="noindex"></head><body><p>${escHtml(title)}</p></body></html>`
  res.setHeader('Content-Type', 'text/html; charset=utf-8')
  res.setHeader('Cache-Control', 'public, s-maxage=60')
  res.status(200).send(html)
}
