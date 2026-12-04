// 디스코드 개인 알림 (PGlite)
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const MIGRATIONS = new URL('../migrations/', import.meta.url)
const uid = (c: string) => `00000000-0000-4000-8000-0000000000${c}`
const A = uid('0a')
const B = uid('0b')
const DA = '123456789012345678'
const DB = '223456789012345678'

const BOOTSTRAP = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb,
    last_sign_in_at timestamptz, email_confirmed_at timestamptz, banned_until timestamptz);
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`

let pg: PGlite
async function as(user: string | null) {
  await pg.exec('reset role')
  await pg.query(`select set_config('request.jwt.claims', $1, false)`, [JSON.stringify(user ? { sub: user, role: 'authenticated' } : {})])
  await pg.exec(`set role ${user ? 'authenticated' : 'anon'}`)
}
async function admin() { await pg.exec('reset role') }
async function svc() { await pg.exec('reset role'); await pg.exec('set role service_role') }
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await pg.query<T>(sql, params)).rows
}

beforeAll(async () => {
  pg = new PGlite()
  await pg.exec(BOOTSTRAP)
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) {
    if (f.includes('storage')) continue
    await pg.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'))
  }
  for (const [id, nick] of [[A, '은빛서리'], [B, '검은방패']]) {
    await pg.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
      id, `${nick}@example.com`, JSON.stringify({ nickname: nick }),
    ])
  }
})

/** 대기열에서 마지막 코드를 꺼내는 대신, 테스트에서는 해시를 직접 바꿔 알려진 코드로 만듭니다. */
async function setCode(user: string, code: string) {
  await admin()
  await pg.query(`update public.discord_links set code_hash = encode(sha256(convert_to($2, 'UTF8')), 'hex'), code_expires_at = now() + interval '10 minutes', code_attempts = 0 where user_id = $1`, [user, code])
}
const notify = async (user: string, title = '새 일정: 고정 레이드') => {
  await admin()
  await q(`insert into public.notifications (user_id, kind, title, body, link) values ($1, 'SCHEDULE_NEW', $2, '참석 여부를 알려 주세요.', '/parties/x/schedules/y')`, [user, title])
}
const pending = async (user: string) => (await admin(), await q<{ kind: string; content: string; discord_user_id: string }>(
  `select kind, content, discord_user_id from public.discord_dm_queue where user_id = $1 and status = 'PENDING' order by created_at, id`, [user]))

describe('디스코드 개인 알림 연동', () => {
  it('연동하기 전에는 알림이 DM 대기열에 들어가지 않는다', async () => {
    await notify(A)
    expect(await pending(A)).toHaveLength(0)
  })

  it('잘못된 ID는 거부하고, 올바르면 코드 DM이 대기열에 들어간다', async () => {
    await as(A)
    await expect(q(`select public.request_discord_link('abc')`)).rejects.toThrow(/invalid discord id/)
    await q(`select public.request_discord_link($1)`, [DA])
    const dm = await pending(A)
    expect(dm).toHaveLength(1)
    expect(dm[0].kind).toBe('LINK_CODE')
    expect(dm[0].discord_user_id).toBe(DA)
    expect(dm[0].content).toMatch(/\*\*\d{6}\*\*/)
  })

  it('확인 전에는 알림 DM이 가지 않고, 코드 해시는 본인도 읽을 수 없다', async () => {
    await notify(A)
    expect((await pending(A)).filter((d) => d.kind === 'SCHEDULE_NEW')).toHaveLength(0)
    await as(A)
    await expect(q(`select code_hash from public.discord_links`)).rejects.toThrow(/permission denied/)
    expect((await q(`select user_id, discord_user_id, verified_at from public.discord_links`))).toHaveLength(1)
    await as(B)
    expect((await q(`select user_id from public.discord_links`))).toHaveLength(0)
  })

  it('틀린 코드는 false이고 5번 틀리면 맞는 코드도 막힌다', async () => {
    await setCode(A, '123456')
    await as(A)
    for (let i = 0; i < 5; i++) expect((await q<{ r: boolean }>(`select public.confirm_discord_link('000000') as r`))[0].r).toBe(false)
    expect((await q<{ r: boolean }>(`select public.confirm_discord_link('123456') as r`))[0].r).toBe(false)
  })

  it('맞는 코드를 넣으면 연동되고 이후 알림이 DM으로 간다', async () => {
    await setCode(A, '654321')
    await as(A)
    expect((await q<{ r: boolean }>(`select public.confirm_discord_link('654321') as r`))[0].r).toBe(true)
    await notify(A)
    const dm = (await pending(A)).filter((d) => d.kind === 'SCHEDULE_NEW')
    expect(dm).toHaveLength(1)
    expect(dm[0].content).toContain('**새 일정: 고정 레이드**')
    expect(dm[0].content).toContain('https://www.eorzearaid.com/parties/x/schedules/y')
  })

  it('다른 사람이 이미 확인한 디스코드 계정은 쓸 수 없다', async () => {
    await as(B)
    await expect(q(`select public.request_discord_link($1)`, [DA])).rejects.toThrow(/discord already linked/)
  })

  it('끄면 알림 DM이 가지 않고, 다시 켜면 간다', async () => {
    await as(A)
    await q(`select public.set_discord_dm_enabled(false)`)
    const before = (await pending(A)).length
    await notify(A)
    expect((await pending(A)).length).toBe(before)
    await as(A)
    await q(`select public.set_discord_dm_enabled(true)`)
    await notify(A)
    expect((await pending(A)).length).toBe(before + 1)
  })

  it('끈 알림 종류는 알림 자체가 만들어지지 않아 DM도 가지 않는다', async () => {
    await as(A)
    await q(`select public.set_muted_notifications(array['SCHEDULE_NEW'])`)
    const before = (await pending(A)).length
    await notify(A)
    expect((await pending(A)).length).toBe(before)
    await as(A)
    await q(`select public.set_muted_notifications(array[]::text[])`)
  })

  it('코드 요청은 1시간에 3번까지다', async () => {
    await as(B)
    for (let i = 0; i < 3; i++) await q(`select public.request_discord_link($1)`, [DB])
    await expect(q(`select public.request_discord_link($1)`, [DB])).rejects.toThrow(/too many requests/)
  })

  it('전송기: 가져가고 보고하면 코드는 지워지고, 영구 실패는 연동을 끈다', async () => {
    await svc()
    const got = await q<{ id: string; discord_user_id: string; content: string }>(`select * from public.dispatch_claim_dm(50)`)
    expect(got.length).toBeGreaterThan(0)
    expect(await q(`select * from public.dispatch_claim_dm(50)`)).toHaveLength(0) // 임대 중
    const code = got.find((g) => g.content.includes('연동 코드'))!
    await q(`select public.dispatch_report_dm($1, true)`, [code.id])
    await admin()
    expect((await q<{ content: string }>(`select content from public.discord_dm_queue where id = $1`, [code.id]))[0].content).toBe('(삭제됨)')
    const mine = got.find((g) => g.discord_user_id === DA && !g.content.includes('연동 코드'))!
    await svc()
    await q(`select public.dispatch_report_dm($1, false, 'HTTP 403 50007', true)`, [mine.id])
    await admin()
    const link = (await q<{ enabled: boolean; last_error: string }>(`select enabled, last_error from public.discord_links where user_id = $1`, [A]))[0]
    expect(link.enabled).toBe(false)
    expect(link.last_error).toMatch(/DM/)
    expect(await pending(A)).toHaveLength(0)
  })

  it('일반 사용자는 전송기 함수를 호출할 수 없다', async () => {
    await as(A)
    await expect(q(`select * from public.dispatch_claim_dm(5)`)).rejects.toThrow(/permission denied/)
  })

  it('연동 해제하면 행이 지워지고 보관 기간이 지난 대기열은 정리된다', async () => {
    await as(A)
    await q(`select public.unlink_discord()`)
    expect(await q(`select 1 from public.discord_links where user_id = $1`, [A])).toHaveLength(0)
    await admin()
    await q(`update public.discord_dm_queue set created_at = now() - interval '8 days' where user_id = $1`, [B])
    await svc()
    const r = (await q<{ r: { discord_dm: number } }>(`select public.run_retention() as r`))[0].r
    expect(r.discord_dm).toBeGreaterThan(0)
  })

  it('로그인하지 않으면 연동할 수 없다', async () => {
    await as(null)
    await expect(q(`select public.request_discord_link($1)`, [DA])).rejects.toThrow(/permission denied/)
  })
})
