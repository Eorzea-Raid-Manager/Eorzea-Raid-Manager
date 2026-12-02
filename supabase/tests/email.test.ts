// 가입 화면의 이메일 중복 확인 (PGlite)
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
  // 인증 전 계정: Z
  await q(`update auth.users set email_confirmed_at = now() where id <> $1`, [Z])
})






const avail = async (email: string) => (await q<{ ok: boolean }>(`select public.email_available($1) as ok`, [email]))[0].ok

describe('이메일 중복 확인', () => {
  it('비로그인 상태에서도 쓸 수 있다', async () => {
    await as(null)
    expect(await avail('새사람@example.com')).toBe(true)
  })

  it('인증을 마친 이메일은 사용할 수 없다', async () => {
    await as(null)
    expect(await avail('은빛서리@example.com')).toBe(false)
  })

  it('대소문자와 앞뒤 공백은 같은 이메일로 본다', async () => {
    await as(null)
    expect(await avail('  은빛서리@EXAMPLE.com ')).toBe(false)
  })

  it('인증 전 계정의 이메일은 다시 가입할 수 있다', async () => {
    await as(null)
    expect(await avail('운영자@example.com')).toBe(true)
  })

  it('형식이 틀린 입력은 거부한다', async () => {
    await as(null)
    for (const bad of ['', 'abc', 'a@b', '@example.com', 'a b@example.com']) {
      await expect(avail(bad), bad).rejects.toThrow(/invalid email/)
    }
  })

  it('분당 호출 수를 넘기면 잠시 막는다', async () => {
    await admin()
    await q(`delete from private.email_check_log`)
    await q(`insert into private.email_check_log select now() from generate_series(1, 60)`)
    await as(null)
    await expect(avail('a@example.com')).rejects.toThrow(/too many email checks/)
  })

  it('1분이 지난 기록은 세지 않는다', async () => {
    await admin()
    await q(`update private.email_check_log set at = now() - interval '2 minutes'`)
    await as(null)
    expect(await avail('a@example.com')).toBe(true)
  })

  it('로그 테이블은 클라이언트가 읽을 수 없다', async () => {
    await as(null)
    await expect(q(`select * from private.email_check_log`)).rejects.toThrow(/permission denied/)
    await as(A)
    await expect(q(`select * from private.email_check_log`)).rejects.toThrow(/permission denied/)
  })
})
