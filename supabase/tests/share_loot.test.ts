// 로스터 공유 링크, 레이드 메모, 장비 분배 기록 (PGlite)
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







const day = (n: number, h = 12) => new Date(Date.now() + n * 86400_000 + h * 3600_000).toISOString()
let SCH = ''
let PROG = ''

describe('준비', () => {
  it('일정과 로스터, 레이드 진행을 만든다', async () => {
    await as(A)
    SCH = (await q<{ id: string }>(`select public.create_schedule($1, '고정 레이드', 'SAVAGE'::public.party_type, $2, $3) as id`, [P1, day(2), day(2, 15)]))[0].id
    await q(`select public.save_roster($1, $2::jsonb)`, [SCH, JSON.stringify([
      { position_code: 'MT', member_user_id: A, job_code: 'PLD', is_substitute: false },
      { position_code: 'H1', member_user_id: C, job_code: 'WHM', is_substitute: false },
      { position_code: 'D1', member_user_id: null, job_code: 'NIN', is_substitute: true, substitute_name: '외부대타' },
    ])])
    PROG = (await q<{ id: string }>(`select public.save_raid_progress($1, null, 'SAVAGE'::public.party_type, '영웅 4층', 4::smallint, '1페이즈', '2페이즈', 'PROGRESS'::public.raid_status) as id`, [P1]))[0].id
    expect(SCH && PROG).toBeTruthy()
  })
})

describe('로스터 공유 링크', () => {
  it('로스터 권한이 있는 사람만 만들 수 있고 같은 링크를 재사용한다', async () => {
    await as(C)
    await expect(q(`select public.create_roster_share($1)`, [SCH])).rejects.toThrow(/forbidden/)
    await as(B)
    await expect(q(`select public.create_roster_share($1)`, [SCH])).rejects.toThrow(/forbidden/)
    await as(A)
    const t1 = (await q<{ t: string }>(`select public.create_roster_share($1) as t`, [SCH]))[0].t
    const t2 = (await q<{ t: string }>(`select public.create_roster_share($1) as t`, [SCH]))[0].t
    expect(t1).toMatch(/^[0-9a-f]{32}$/)
    expect(t2).toBe(t1)
  })

  it('로그인 없이 토큰으로 닉네임과 직업만 볼 수 있다', async () => {
    await as(A)
    const t = (await q<{ token: string }>(`select token from public.roster_shares where schedule_id = $1`, [SCH]))[0].token
    await as(null)
    const r = (await q<{ r: { party_name: string; assignments: { name: string; job: string; job_name: string; icon_url: string }[] } }>(`select public.get_shared_roster($1) as r`, [t]))[0].r
    expect(r.party_name).toBe('P1')
    const names = r.assignments.map((a) => a.name)
    expect(names).toContain('은빛서리')
    expect(names).toContain('외부대타')
    expect(r.assignments.find((a) => a.job === 'PLD')?.job_name).toBe('나이트')
    expect(r.assignments.find((a) => a.job === 'PLD')?.icon_url).toMatch(/^https:\/\/v2\.xivapi\.com/)
    expect(JSON.stringify(r)).not.toMatch(/example\.com/)
  })

  it('잘못된 토큰과 비로그인 직접 조회는 거부된다', async () => {
    await as(null)
    await expect(q(`select public.get_shared_roster('nope')`)).rejects.toThrow(/share not found/)
    await expect(q(`select * from public.roster_shares`)).rejects.toThrow()
  })

  it('공대원은 링크 토큰을 조회할 수 없다', async () => {
    await as(C)
    expect(await q(`select * from public.roster_shares`)).toEqual([])
  })

  it('폐기하거나 만료되면 열리지 않고, 폐기 후 다시 만들면 새 링크가 된다', async () => {
    await as(A)
    const old = (await q<{ token: string }>(`select token from public.roster_shares where schedule_id = $1`, [SCH]))[0].token
    await q(`select public.revoke_roster_share($1)`, [SCH])
    await as(null)
    await expect(q(`select public.get_shared_roster($1)`, [old])).rejects.toThrow(/share not found/)
    await as(A)
    const fresh = (await q<{ t: string }>(`select public.create_roster_share($1, 1) as t`, [SCH]))[0].t
    expect(fresh).not.toBe(old)
    await admin()
    await q(`update public.roster_shares set expires_at = now() - interval '1 minute' where token = $1`, [fresh])
    await as(null)
    await expect(q(`select public.get_shared_roster($1)`, [fresh])).rejects.toThrow(/share not found/)
  })

  it('유효 시간 범위를 검사한다', async () => {
    await as(A)
    await expect(q(`select public.create_roster_share($1, 0)`, [SCH])).rejects.toThrow(/invalid hours/)
    await expect(q(`select public.create_roster_share($1, 9999)`, [SCH])).rejects.toThrow(/invalid hours/)
  })
})

describe('레이드 메모', () => {
  it('레이드 권한자만 저장하고 공대원은 읽는다', async () => {
    await as(C)
    await expect(q(`select public.save_raid_notes($1, 'x')`, [PROG])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.save_raid_notes($1, '  2페이즈 가운데 장판 주의  ')`, [PROG])
    await as(C)
    expect((await q<{ notes: string }>(`select notes from public.raid_progress where id = $1`, [PROG]))[0].notes).toBe('2페이즈 가운데 장판 주의')
    await as(A)
    await q(`select public.save_raid_notes($1, '   ')`, [PROG])
    expect((await q<{ notes: string | null }>(`select notes from public.raid_progress where id = $1`, [PROG]))[0].notes).toBeNull()
  })

  it('너무 긴 메모는 거부된다', async () => {
    await as(A)
    await expect(q(`select public.save_raid_notes($1, $2)`, [PROG, 'a'.repeat(2001)])).rejects.toThrow()
  })
})

describe('장비 분배 기록', () => {
  const today = () => new Date().toISOString().slice(0, 10)
  let LOOT = ''
  it('권한자가 공대원에게 분배를 기록한다', async () => {
    await as(A)
    LOOT = (await q<{ id: string }>(`select public.save_loot($1, null, $2, 4::smallint, '영웅 무기 상자', 'WEAPON', $3, $4::date, null) as id`, [P1, PROG, C, today()]))[0].id
    await as(C)
    const rows = await q<{ recipient_name: string }>(`select recipient_name from public.loot_records where party_id = $1`, [P1])
    expect(rows[0].recipient_name).toBe('모그리사랑')
  })

  it('일반 공대원과 외부인은 기록할 수 없고 외부인은 볼 수 없다', async () => {
    await as(C)
    await expect(q(`select public.save_loot($1, null, null, null, 'x', 'OTHER', $2, $3::date)`, [P1, C, today()])).rejects.toThrow(/forbidden/)
    await as(B)
    expect(await q(`select * from public.loot_records`)).toEqual([])
  })

  it('받는 사람은 공대원이어야 하고 미래 날짜는 거부된다', async () => {
    await as(A)
    await expect(q(`select public.save_loot($1, null, null, null, 'x', 'OTHER', $2, $3::date)`, [P1, B, today()])).rejects.toThrow(/member/)
    await expect(q(`select public.save_loot($1, null, null, null, 'x', 'OTHER', $2, $3::date)`, [P1, C, '2099-01-01'])).rejects.toThrow(/future/)
  })

  it('수정과 삭제, 다른 공대 진행 연결 거부', async () => {
    await as(A)
    await q(`select public.save_loot($1, $2, $3, 4::smallint, '영웅 무기 상자', 'WEAPON', $4, $5::date, '교환')`, [P1, LOOT, PROG, E, today()])
    expect((await q<{ recipient_name: string }>(`select recipient_name from public.loot_records where id = $1`, [LOOT]))[0].recipient_name).toBe('푸른칼날')
    await as(B)
    const other = (await q<{ id: string }>(`select id from public.parties where name = 'P2'`))[0].id
    await expect(q(`select public.save_loot($1, null, $2, null, 'x', 'OTHER', $3, $4::date)`, [other, PROG, B, today()])).rejects.toThrow(/not found/)
    await as(A)
    await q(`select public.delete_loot($1)`, [LOOT])
    expect(await q(`select * from public.loot_records`)).toEqual([])
  })
})

describe('직업 아이콘', () => {
  it('모든 직업에 아이콘 주소가 채워진다', async () => {
    await admin()
    const rows = await q(`select code from public.jobs where icon_url is null`)
    expect(rows).toEqual([])
  })
})
