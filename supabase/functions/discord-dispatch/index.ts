// 디스코드 전송기 (Supabase Edge Function, Deno)
// 1분마다 호출됩니다: ① 자동 리마인더를 대기열에 넣고 ② 대기 중인 알림을 디스코드 웹훅으로 보내고
// ③ 연동한 사람의 개인 알림(DM)을 봇으로 보냅니다. ③은 DISCORD_BOT_TOKEN이 있을 때만 동작합니다.
// 호출 주체 확인은 x-dispatch-secret 헤더로 합니다. (--no-verify-jwt로 배포)
import { createClient } from 'jsr:@supabase/supabase-js@2'

const encoder = new TextEncoder()

/** 길이가 달라도 같은 시간이 걸리도록 비교합니다. */
function safeEqual(a: string, b: string) {
  const x = encoder.encode(a)
  const y = encoder.encode(b)
  let diff = x.length ^ y.length
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0)
  return diff === 0
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

// 다시 시도해도 소용없는 디스코드 오류 코드: 이 사람에게는 DM을 보낼 수 없거나 없는 사용자
const PERMANENT_CODES = new Set([50007, 10013, 50278])

type DmResult = { ok: true } | { ok: false; error: string; permanent: boolean }

async function sendDm(token: string, userId: string, content: string, channels: Map<string, string>): Promise<DmResult> {
  const headers = { 'content-type': 'application/json', authorization: `Bot ${token}` }
  const fail = async (res: Response, step: string): Promise<DmResult> => {
    const text = (await res.text()).slice(0, 200)
    let code = 0
    try { code = (JSON.parse(text) as { code?: number }).code ?? 0 } catch { /* JSON이 아니면 코드 없음 */ }
    return { ok: false, error: `${step} HTTP ${res.status} ${text}`, permanent: PERMANENT_CODES.has(code) }
  }
  let channel = channels.get(userId)
  if (!channel) {
    const res = await fetch('https://discord.com/api/v10/users/@me/channels', { method: 'POST', headers, body: JSON.stringify({ recipient_id: userId }) })
    if (!res.ok) return fail(res, 'channel')
    channel = ((await res.json()) as { id: string }).id
    channels.set(userId, channel)
  }
  const res = await fetch(`https://discord.com/api/v10/channels/${channel}/messages`, {
    method: 'POST', headers, body: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
  })
  return res.ok ? { ok: true } : fail(res, 'message')
}

Deno.serve(async (req) => {
  const secret = Deno.env.get('DISPATCH_SECRET') ?? ''
  if (!secret || !safeEqual(req.headers.get('x-dispatch-secret') ?? '', secret)) {
    return new Response('unauthorized', { status: 401 })
  }

  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false },
  })

  const reminders = await db.rpc('dispatch_run_reminders')
  if (reminders.error) console.error('reminders failed', reminders.error.message)

  const claimed = await db.rpc('dispatch_claim', { p_limit: 20 })
  if (claimed.error) return new Response(claimed.error.message, { status: 500 })

  let sent = 0
  let failed = 0
  for (const item of claimed.data as Array<{ id: string; content: string; webhook_url: string | null }>) {
    if (!item.webhook_url) {
      await db.rpc('dispatch_report', { p_id: item.id, p_ok: false, p_error: '웹훅이 설정되지 않았거나 꺼져 있어요.' })
      failed++
      continue
    }
    try {
      const res = await fetch(item.webhook_url, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        // @everyone·역할 멘션이 본문에 섞여도 실제 호출은 일어나지 않게 합니다.
        body: JSON.stringify({ content: item.content, allowed_mentions: { parse: [] } }),
      })
      if (res.ok) {
        await db.rpc('dispatch_report', { p_id: item.id, p_ok: true })
        sent++
      } else {
        const body = (await res.text()).slice(0, 150)
        await db.rpc('dispatch_report', { p_id: item.id, p_ok: false, p_error: `HTTP ${res.status} ${body}` })
        failed++
      }
    } catch (e) {
      await db.rpc('dispatch_report', { p_id: item.id, p_ok: false, p_error: String(e).slice(0, 200) })
      failed++
    }
    await sleep(350) // 웹훅 속도 제한을 넘지 않도록
  }

  // ③ 개인 알림(DM)
  let dmSent = 0
  let dmFailed = 0
  const botToken = Deno.env.get('DISCORD_BOT_TOKEN')
  if (botToken) {
    const dms = await db.rpc('dispatch_claim_dm', { p_limit: 20 })
    if (dms.error) console.error('dm claim failed', dms.error.message)
    const channels = new Map<string, string>()
    for (const item of (dms.data ?? []) as Array<{ id: string; discord_user_id: string; content: string }>) {
      try {
        const r = await sendDm(botToken, item.discord_user_id, item.content, channels)
        if (r.ok) {
          await db.rpc('dispatch_report_dm', { p_id: item.id, p_ok: true })
          dmSent++
        } else {
          await db.rpc('dispatch_report_dm', { p_id: item.id, p_ok: false, p_error: r.error, p_permanent: r.permanent })
          dmFailed++
        }
      } catch (e) {
        await db.rpc('dispatch_report_dm', { p_id: item.id, p_ok: false, p_error: String(e).slice(0, 200), p_permanent: false })
        dmFailed++
      }
      await sleep(400)
    }
  }

  return Response.json({ reminders: reminders.data ?? 0, sent, failed, dmSent, dmFailed })
})
