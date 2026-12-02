// 플랫폼 관리자: 가입자 목록, 강제 탈퇴, 처리 기록 (PGlite)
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






type UserRow = { id: string; email: string; nickname: string; party_count: string; owned_party_count: string; is_admin: boolean; total_count: string }

describe('관리자 권한 확인', () => {
  it('관리자만 true를 받는다', async () => {
    await as(Z)
    expect((await q<{ ok: boolean }>(`select public.am_i_platform_admin() as ok`))[0].ok).toBe(true)
    await as(A)
    expect((await q<{ ok: boolean }>(`select public.am_i_platform_admin() as ok`))[0].ok).toBe(false)
  })

  it('관리자가 아니면 목록·통계·탈퇴·기록 모두 거부된다', async () => {
    await as(A)
    await expect(q(`select * from public.admin_list_users()`)).rejects.toThrow(/forbidden/)
    await expect(q(`select * from public.admin_overview()`)).rejects.toThrow(/forbidden/)
    await expect(q(`select * from public.admin_list_actions()`)).rejects.toThrow(/forbidden/)
    await expect(q(`select * from public.admin_delete_user($1, '사유')`, [C])).rejects.toThrow(/forbidden/)
  })

  it('비로그인은 실행 권한 자체가 없다', async () => {
    await as(null)
    await expect(q(`select * from public.admin_list_users()`)).rejects.toThrow(/permission denied/)
  })

  it('내부 검사 함수는 로그인 사용자가 직접 부를 수 없다', async () => {
    await admin()
    const r = await q<{ ok: boolean }>(`select has_function_privilege('authenticated', 'private.require_platform_admin()', 'EXECUTE') as ok`)
    expect(r[0].ok).toBe(false)
  })
})

describe('가입자 목록', () => {
  it('전체 수와 공대 소속 수를 함께 준다', async () => {
    await as(Z)
    const rows = await q<UserRow>(`select * from public.admin_list_users()`)
    expect(rows).toHaveLength(6)
    expect(Number(rows[0].total_count)).toBe(6)
    const a = rows.find((r) => r.id === A)!
    expect(a.email).toBe('은빛서리@example.com')
    expect(Number(a.party_count)).toBe(1)
    expect(Number(a.owned_party_count)).toBe(1)
    expect(rows.find((r) => r.id === Z)!.is_admin).toBe(true)
  })

  it('닉네임이나 이메일 일부로 찾는다', async () => {
    await as(Z)
    expect((await q<UserRow>(`select * from public.admin_list_users('카벙')`)).map((r) => r.id)).toEqual([D])
    expect((await q<UserRow>(`select * from public.admin_list_users('검은방패@')`)).map((r) => r.id)).toEqual([B])
  })

  it('페이지를 나눠 가져와도 전체 수는 그대로다', async () => {
    await as(Z)
    const page = await q<UserRow>(`select * from public.admin_list_users(null, 2, 2)`)
    expect(page).toHaveLength(2)
    expect(Number(page[0].total_count)).toBe(6)
  })

  it('통계 숫자를 준다', async () => {
    await as(Z)
    const r = (await q<{ total_users: string; active_parties: string }>(`select * from public.admin_overview()`))[0]
    expect(Number(r.total_users)).toBe(6)
    expect(Number(r.active_parties)).toBe(2)
  })
})

describe('강제 탈퇴', () => {
  it('자기 자신과 다른 관리자는 탈퇴시킬 수 없다', async () => {
    await as(Z)
    await expect(q(`select * from public.admin_delete_user($1, '테스트')`, [Z])).rejects.toThrow(/yourself/)
    await admin()
    await q(`insert into public.platform_admins (user_id) values ($1)`, [E])
    await as(Z)
    await expect(q(`select * from public.admin_delete_user($1, '테스트')`, [E])).rejects.toThrow(/an admin/)
    await admin()
    await q(`delete from public.platform_admins where user_id = $1`, [E])
  })

  it('사유 없이는 탈퇴시킬 수 없다', async () => {
    await as(Z)
    await expect(q(`select * from public.admin_delete_user($1, ' ')`, [C])).rejects.toThrow(/reason required/)
  })

  it('공대원을 탈퇴시키면 계정과 소속이 사라진다', async () => {
    await as(Z)
    const r = (await q<{ transferred: number; deleted_parties: number }>(`select * from public.admin_delete_user($1, '부정 이용')`, [E]))[0]
    expect(r).toEqual({ transferred: 0, deleted_parties: 0 })
    await admin()
    expect(await q(`select 1 from auth.users where id = $1`, [E])).toHaveLength(0)
    expect(await q(`select 1 from public.profiles where id = $1`, [E])).toHaveLength(0)
    expect(await q(`select 1 from public.party_members where user_id = $1`, [E])).toHaveLength(0)
  })

  it('공대장을 탈퇴시키면 부공대장이 공대장이 된다', async () => {
    await as(Z)
    const r = (await q<{ transferred: number; deleted_parties: number }>(`select * from public.admin_delete_user($1, '사칭')`, [A]))[0]
    expect(r).toEqual({ transferred: 1, deleted_parties: 0 })
    await admin()
    const owner = await q<{ user_id: string }>(`select user_id from public.party_members where party_id = $1 and role = 'OWNER'`, [P1])
    expect(owner.map((o) => o.user_id)).toEqual([D])
    const log = await q<{ after: { by: string } }>(`select after from public.audit_logs where party_id = $1 and action = 'party.transfer' order by id desc limit 1`, [P1])
    expect(log[0].after.by).toBe('platform_admin')
  })

  it('혼자인 공대의 공대장을 탈퇴시키면 그 공대는 삭제된다', async () => {
    await admin()
    const p2 = (await q<{ id: string }>(`select party_id as id from public.party_members where user_id = $1`, [B]))[0].id
    await as(Z)
    const r = (await q<{ transferred: number; deleted_parties: number }>(`select * from public.admin_delete_user($1, '스팸 공대')`, [B]))[0]
    expect(r).toEqual({ transferred: 0, deleted_parties: 1 })
    await admin()
    expect(await q(`select 1 from public.parties where id = $1`, [p2])).toHaveLength(0)
  })

  it('없는 사용자는 찾을 수 없다고 알려 준다', async () => {
    await as(Z)
    await expect(q(`select * from public.admin_delete_user($1, '사유')`, [E])).rejects.toThrow(/user not found/)
  })

  it('처리 기록에 닉네임과 사유가 남고 이메일은 남지 않는다', async () => {
    await as(Z)
    const rows = await q<{ action: string; before: Record<string, unknown>; after: { reason: string }; actor_nickname: string }>(`select * from public.admin_list_actions()`)
    expect(rows).toHaveLength(3)
    expect(rows[0].actor_nickname).toBe('운영자')
    expect(rows[0].after.reason).toBe('스팸 공대')
    expect(rows.map((r) => r.before.nickname)).toEqual(['검은방패', '은빛서리', '푸른칼날'])
    expect(JSON.stringify(rows)).not.toContain('@example.com')
  })
})
