// 알림 종류별 끄기 (PGlite)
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


const kindsOf = async (user: string) => {
  await admin()
  return (await q<{ kind: string }>(`select kind from public.notifications where user_id = $1`, [user])).map((r) => r.kind).sort()
}

describe('알림 종류별 끄기', () => {
  it('끄지 않았다면 새 일정 알림을 받는다', async () => {
    await as(A)
    await q(`select public.create_schedule($1, '기본 알림', 'SAVAGE'::public.party_type, now() + interval '2 days', now() + interval '2 days 3 hours', null, null, null, null)`, [P1])
    expect(await kindsOf(C)).toContain('SCHEDULE_NEW')
  })

  it('끈 종류는 알림이 만들어지지 않고, 다른 종류는 그대로 온다', async () => {
    await as(C)
    await q(`select public.set_muted_notifications($1)`, [['SCHEDULE_NEW', 'ANNOUNCEMENT']])
    await admin()
    await q(`delete from public.notifications where user_id = $1`, [C])
    await as(A)
    await q(`select public.create_schedule($1, '끈 뒤 일정', 'SAVAGE'::public.party_type, now() + interval '3 days', now() + interval '3 days 3 hours', null, null, null, null)`, [P1])
    expect(await kindsOf(C)).not.toContain('SCHEDULE_NEW')
    expect(await kindsOf(E)).toContain('SCHEDULE_NEW')
  })

  it('가입 관련 알림과 모르는 종류는 끌 수 없다', async () => {
    await as(C)
    await expect(q(`select public.set_muted_notifications($1)`, [['JOIN_REQUEST']])).rejects.toThrow(/invalid kind/)
    await expect(q(`select public.set_muted_notifications($1)`, [['NOPE']])).rejects.toThrow(/invalid kind/)
  })

  it('빈 목록으로 저장하면 모두 다시 켜지고, 중복은 정리된다', async () => {
    await as(C)
    await q(`select public.set_muted_notifications($1)`, [['RAID_CLEAR', 'RAID_CLEAR']])
    expect((await q<{ muted_kinds: string[] }>(`select muted_kinds from public.notification_prefs`))[0].muted_kinds).toEqual(['RAID_CLEAR'])
    await q(`select public.set_muted_notifications($1)`, [[]])
    expect((await q<{ muted_kinds: string[] }>(`select muted_kinds from public.notification_prefs`))[0].muted_kinds).toEqual([])
  })

  it('설정은 본인만 읽을 수 있고, 직접 쓸 수 없다', async () => {
    await as(D)
    await q(`select public.set_muted_notifications($1)`, [['POLL_NEW']])
    await as(E)
    expect(await q(`select 1 from public.notification_prefs`)).toHaveLength(0)
    await expect(q(`insert into public.notification_prefs (user_id, muted_kinds) values ($1, '{}')`, [E])).rejects.toThrow()
  })

  it('로그인하지 않으면 호출할 수 없다', async () => {
    await as(null)
    await expect(q(`select public.set_muted_notifications($1)`, [[]])).rejects.toThrow()
  })
})
