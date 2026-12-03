// 미인증 계정 정리와 가입자 목록 필터 (PGlite)
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const MIGRATIONS = new URL('../migrations/', import.meta.url)
const uid = (c: string) => `00000000-0000-4000-8000-0000000000${c}`
const A = uid('0a') // P1 공대장
const B = uid('0b') // P2 공대장
const C = uid('0c') // P1 공대원
const D = uid('0d') // P1 부공대장
const E = uid('0e') // P1 공대원
const Z = uid('0f') // 플랫폼 관리자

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
const admin = () => pg.exec('reset role')
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await pg.query<T>(sql, params)).rows
}


let P1 = ''

async function addMember(party: string, owner: string, user: string) {
  await as(owner)
  const inv = (await q<{ token: string }>(`select * from public.create_invite($1, 72, null)`, [party]))[0]
  await as(user)
  const req = (await q<{ r: string }>(`select public.request_join($1, 'hi') as r`, [inv.token]))[0].r
  await as(owner)
  await q(`select public.decide_join_request($1, true)`, [req])
}


beforeAll(async () => {
  pg = new PGlite()
  await pg.exec(BOOTSTRAP)
  for (const f of readdirSync(MIGRATIONS).filter((x) => x.endsWith('.sql')).sort()) {
    if (f.includes('storage')) continue
    await pg.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'))
  }
  for (const [id, nick] of [[A, '은빛서리'], [B, '검은방패'], [C, '모그리사랑'], [D, '카벙클'], [E, '푸른칼날'], [Z, '운영자']]) {
    await pg.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
      id, `${nick}@example.com`, JSON.stringify({ nickname: nick }),
    ])
  }
  await as(A)
  P1 = (await q<{ id: string }>(`select public.create_party('P1', null, 'SAVAGE'::public.party_type, 8::smallint) as id`))[0].id
  await as(B)
  await q(`select public.create_party('P2', null, 'SAVAGE'::public.party_type, 8::smallint)`)
  await addMember(P1, A, C)
  await addMember(P1, A, D)
  await addMember(P1, A, E)
  await as(A)
  await q(`select public.set_member_role($1, $2, 'SUB_LEADER')`, [P1, D])
  await admin()
  await q(`insert into public.platform_admins (user_id) values ($1)`, [Z])
})

const ago = (id: string, days: number) => pg.query(`update public.profiles set created_at = now() - make_interval(days => $2) where id = $1`, [id, days])

describe('미인증 계정 정리', () => {
  it('가입 3일이 지난 미인증·미로그인 계정만 지운다', async () => {
    await admin()
    // A·B는 인증 완료, C는 오래된 미인증, D는 3일 안 된 미인증, E는 오래됐지만 로그인한 적 있음
    await q(`update auth.users set email_confirmed_at = now() where id = any($1::uuid[])`, [[A, B]])
    await q(`update auth.users set last_sign_in_at = now() where id = $1`, [E])
    await ago(C, 10); await ago(D, 1); await ago(E, 10); await ago(Z, 10)
    const r = (await q<{ r: { unverified: number } }>(`select public.run_retention() as r`))[0].r
    expect(r.unverified).toBe(1)
    const left = (await q<{ id: string }>(`select id from auth.users`)).map((x) => x.id)
    expect(left).not.toContain(C)
    expect(left).toEqual(expect.arrayContaining([A, B, D, E, Z]))
    expect((await q(`select 1 from public.profiles where id = $1`, [C])).length).toBe(0)
  })

  it('운영자와 정지된 계정은 지우지 않는다', async () => {
    await admin()
    await q(`update auth.users set banned_until = now() + interval '30 days' where id = $1`, [D])
    await ago(D, 10)
    expect((await q<{ r: { unverified: number } }>(`select public.run_retention() as r`))[0].r.unverified).toBe(0)
  })
})

describe('가입자 목록 미인증 필터', () => {
  it('운영자만 쓸 수 있고, 필터를 켜면 미인증만 나온다', async () => {
    await as(A)
    await expect(q(`select * from public.admin_list_users(null, 30, 0, true)`)).rejects.toThrow()
    await as(Z)
    const all = await q<{ id: string }>(`select * from public.admin_list_users(null, 30, 0, false)`)
    const only = await q<{ id: string; email_confirmed_at: string | null }>(`select * from public.admin_list_users(null, 30, 0, true)`)
    expect(only.length).toBeLessThan(all.length)
    expect(only.every((x) => x.email_confirmed_at === null)).toBe(true)
    expect(only.map((x) => x.id)).not.toContain(A)
  })
})
