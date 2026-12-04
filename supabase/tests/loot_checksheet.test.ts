// 장비 분배 체크시트: 지급 체크, 획득 방식, 직업 (PGlite)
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


const today = () => new Date().toISOString().slice(0, 10)
let L = ''

describe('분배 체크시트', () => {
  it('새 기록은 대기로 시작하고 획득 방식과 직업이 저장된다', async () => {
    await as(A)
    L = (await q<{ id: string }>(
      `select public.save_loot($1, null, null, 2::smallint, '영웅 머리 방어구', 'HEAD', $2, $3::date, null, 'PURCHASE', 'DRK') as id`,
      [P1, C, today()]))[0].id
    const r = (await q<{ acquired_via: string; job_code: string; delivered_at: string | null }>(
      `select acquired_via, job_code, delivered_at from public.loot_records where id = $1`, [L]))[0]
    expect(r.acquired_via).toBe('PURCHASE')
    expect(r.job_code).toBe('DRK')
    expect(r.delivered_at).toBeNull()
  })

  it('옛 방식 호출(새 인자 없이)도 된다', async () => {
    await as(A)
    const id = (await q<{ id: string }>(`select public.save_loot($1, null, null, null, '장갑', 'HANDS', $2, $3::date) as id`, [P1, C, today()]))[0].id
    expect((await q<{ acquired_via: string }>(`select acquired_via from public.loot_records where id = $1`, [id]))[0].acquired_via).toBe('DROP')
  })

  it('잘못된 획득 방식과 직업은 거부된다', async () => {
    await as(A)
    await expect(q(`select public.save_loot($1, null, null, null, 'x', 'OTHER', $2, $3::date, null, 'STEAL', null)`, [P1, C, today()])).rejects.toThrow(/invalid via/)
    await expect(q(`select public.save_loot($1, null, null, null, 'x', 'OTHER', $2, $3::date, null, 'DROP', 'ZZZ')`, [P1, C, today()])).rejects.toThrow(/invalid job/)
  })

  it('지급을 체크하면 누가 언제 했는지 남고 변경 기록에도 남는다', async () => {
    await as(A)
    await q(`select public.set_loot_delivered($1, true)`, [L])
    const r = (await q<{ delivered_at: string | null; delivered_by: string | null }>(`select delivered_at, delivered_by from public.loot_records where id = $1`, [L]))[0]
    expect(r.delivered_at).not.toBeNull()
    expect(r.delivered_by).toBe(A)
    const logs = await q<{ action: string }>(`select action from public.audit_logs where target_id = $1`, [L])
    expect(logs.map((x) => x.action)).toEqual(['loot.deliver'])
  })

  it('같은 상태로 다시 체크해도 변경 기록이 늘지 않고, 해제하면 비워진다', async () => {
    await as(A)
    await q(`select public.set_loot_delivered($1, true)`, [L])
    await q(`select public.set_loot_delivered($1, false)`, [L])
    const r = (await q<{ delivered_at: string | null; delivered_by: string | null }>(`select delivered_at, delivered_by from public.loot_records where id = $1`, [L]))[0]
    expect(r.delivered_at).toBeNull()
    expect(r.delivered_by).toBeNull()
    const logs = await q<{ action: string }>(`select action from public.audit_logs where target_id = $1 order by id`, [L])
    expect(logs.map((x) => x.action)).toEqual(['loot.deliver', 'loot.undeliver'])
  })

  it('권한이 없는 공대원과 외부인은 체크할 수 없다', async () => {
    await as(E)
    await expect(q(`select public.set_loot_delivered($1, true)`, [L])).rejects.toThrow(/forbidden/)
    await as(B)
    await expect(q(`select public.set_loot_delivered($1, true)`, [L])).rejects.toThrow(/forbidden|not found/)
    await as(null)
    await expect(q(`select public.set_loot_delivered($1, true)`, [L])).rejects.toThrow(/permission denied/)
  })
})


describe('아이템 아이콘 번호', () => {
  it('아이콘 번호를 저장하고 수정하면 바뀌며, 번호 없이 호출해도 된다', async () => {
    await as(A)
    const id = (await q<{ id: string }>(
      `select public.save_loot($1, null, null, 2::smallint, '영웅 장갑', 'HANDS', $2, $3::date, null, 'DROP', null, 36763) as id`, [P1, C, today()]))[0].id
    expect((await q<{ item_icon: number }>(`select item_icon from public.loot_records where id = $1`, [id]))[0].item_icon).toBe(36763)
    await q(`select public.save_loot($1, $2, null, 2::smallint, '영웅 장갑', 'HANDS', $3, $4::date, null, 'DROP', null, null)`, [P1, id, C, today()])
    expect((await q<{ item_icon: number | null }>(`select item_icon from public.loot_records where id = $1`, [id]))[0].item_icon).toBeNull()
    const old = (await q<{ id: string }>(`select public.save_loot($1, null, null, null, '무기', 'WEAPON', $2, $3::date) as id`, [P1, C, today()]))[0].id
    expect((await q<{ item_icon: number | null }>(`select item_icon from public.loot_records where id = $1`, [old]))[0].item_icon).toBeNull()
  })

  it('범위를 벗어난 아이콘 번호는 거부된다', async () => {
    await as(A)
    await expect(q(`select public.save_loot($1, null, null, null, 'x', 'OTHER', $2, $3::date, null, 'DROP', null, 0)`, [P1, C, today()])).rejects.toThrow()
    await expect(q(`select public.save_loot($1, null, null, null, 'x', 'OTHER', $2, $3::date, null, 'DROP', null, 1000000)`, [P1, C, today()])).rejects.toThrow()
  })
})
