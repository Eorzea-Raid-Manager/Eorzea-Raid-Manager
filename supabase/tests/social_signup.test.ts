// 소셜 가입: 이메일 없는 계정의 프로필 생성 (PGlite)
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


const nickOf = async (id: string) => {
  await admin()
  return (await q<{ nickname: string }>(`select nickname from public.profiles where id = $1`, [id]))[0]?.nickname
}
const newUser = async (email: string | null, meta: Record<string, unknown>) => {
  await admin()
  const id = crypto.randomUUID()
  await q(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [id, email, JSON.stringify(meta)])
  return id
}

describe('소셜 가입 프로필 생성', () => {
  it('이메일이 없는 카카오 계정도 name으로 프로필이 만들어진다', async () => {
    expect(await nickOf(await newUser(null, { name: '카카오유저' }))).toBe('카카오유저')
  })
  it('nickname이 name보다 우선한다', async () => {
    expect(await nickOf(await newUser('a@example.com', { nickname: '직접입력', name: '카카오' }))).toBe('직접입력')
  })
  it('이름이 없으면 이메일 앞부분을 쓴다', async () => {
    expect(await nickOf(await newUser('hello@example.com', {}))).toBe('hello')
  })
  it('이메일도 이름도 없으면 user + 아이디 앞 4자리', async () => {
    const id = await newUser(null, {})
    expect(await nickOf(id)).toBe(`user${id.slice(0, 4)}`)
  })
  it('너무 짧거나 긴 이름은 보정한다', async () => {
    const id = await newUser(null, { name: '가' })
    expect(await nickOf(id)).toBe(`user${id.slice(0, 4)}`)
    expect(await nickOf(await newUser(null, { name: '가'.repeat(30) }))).toBe('가'.repeat(20))
  })
  it('공백뿐인 이름은 무시한다', async () => {
    expect(await nickOf(await newUser(null, { nickname: '   ', name: '실제이름' }))).toBe('실제이름')
  })
})
