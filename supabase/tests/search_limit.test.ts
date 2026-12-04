// 공개 공대 검색 요청 횟수 제한 (PGlite)
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const MIGRATIONS = new URL('../migrations/', import.meta.url)
const uid = (c: string) => `00000000-0000-4000-8000-0000000000${c}`
const A = uid('0a')
const B = uid('0b')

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
const search = () => pg.query(`select * from public.search_public_parties()`)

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

describe('공개 공대 검색 횟수 제한', () => {
  it('1분에 20번까지는 되고 21번째부터 막힌다', async () => {
    await as(A)
    for (let i = 0; i < 20; i++) await search()
    await expect(search()).rejects.toThrow(/too many searches/)
  })

  it('다른 사람의 횟수에는 영향이 없다', async () => {
    await as(B)
    await expect(search()).resolves.toBeTruthy()
  })

  it('1분이 지나면 다시 된다', async () => {
    await pg.exec('reset role')
    await pg.query(`update public.search_hits set at = now() - interval '2 minutes' where user_id = $1`, [A])
    await as(A)
    await expect(search()).resolves.toBeTruthy()
  })

  it('하루 300번을 넘으면 막힌다', async () => {
    await pg.exec('reset role')
    await pg.query(`delete from public.search_hits where user_id = $1`, [B])
    await pg.query(
      `insert into public.search_hits (user_id, at) select $1, now() - interval '5 minutes' - (g || ' seconds')::interval from generate_series(1, 300) g`, [B])
    await as(B)
    await expect(search()).rejects.toThrow(/too many searches/)
  })

  it('하루가 지난 기록은 지워지고 다시 된다', async () => {
    await pg.exec('reset role')
    await pg.query(`update public.search_hits set at = now() - interval '2 days' where user_id = $1`, [B])
    await as(B)
    await expect(search()).resolves.toBeTruthy()
    await pg.exec('reset role')
    const n = (await pg.query<{ c: string }>(`select count(*)::text as c from public.search_hits where user_id = $1`, [B])).rows[0].c
    expect(n).toBe('1')
  })

  it('로그인하지 않으면 쓸 수 없고 기록 표에는 직접 접근할 수 없다', async () => {
    await as(null)
    await expect(search()).rejects.toThrow(/permission denied|not authenticated/)
    await as(A)
    await expect(pg.query(`select * from public.search_hits`)).rejects.toThrow(/permission denied/)
  })
})
