// 로스터 편집 링크 (PGlite)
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
let VIEW = ''
let EDIT = ''
const roster = (...items: object[]) => JSON.stringify(items)

describe('편집 링크', () => {
  it('준비: 일정과 로스터', async () => {
    await as(A)
    SCH = (await q<{ id: string }>(`select public.create_schedule($1, '고정 레이드', 'SAVAGE'::public.party_type, $2, $3) as id`, [P1, day(2), day(2, 15)]))[0].id
    await q(`select public.save_roster($1, $2::jsonb)`, [SCH, roster({ position_code: 'MT', member_user_id: A, job_code: 'PLD' })])
    expect(SCH).toBeTruthy()
  })

  it('보기 링크와 편집 링크는 따로 만들어지고 각각 재사용된다', async () => {
    await as(C)
    await expect(q(`select public.create_roster_share($1, 168, true)`, [SCH])).rejects.toThrow(/forbidden/)
    await as(A)
    VIEW = (await q<{ t: string }>(`select public.create_roster_share($1) as t`, [SCH]))[0].t
    EDIT = (await q<{ t: string }>(`select public.create_roster_share($1, 168, true) as t`, [SCH]))[0].t
    expect(VIEW).not.toBe(EDIT)
    expect((await q<{ t: string }>(`select public.create_roster_share($1, 168, true) as t`, [SCH]))[0].t).toBe(EDIT)
    const logs = await q<{ action: string }>(`select action from public.audit_logs where action like 'roster.share%' order by id`)
    expect(logs.map((l) => l.action)).toEqual(['roster.share', 'roster.share_edit'])
  })

  it('로그인하지 않았거나 보기 링크면 공대원 목록과 id가 보이지 않는다', async () => {
    await as(null)
    const anon = (await q<{ r: { can_edit: boolean; editable: boolean; members: unknown[]; assignments: Array<{ member_user_id: string | null }> } }>(`select public.get_shared_roster($1) as r`, [EDIT]))[0].r
    expect(anon.can_edit).toBe(true)
    expect(anon.editable).toBe(false)
    expect(anon.members).toEqual([])
    expect(anon.assignments[0].member_user_id).toBeNull()
    await as(B)
    const view = (await q<{ r: { editable: boolean; members: unknown[] } }>(`select public.get_shared_roster($1) as r`, [VIEW]))[0].r
    expect(view.editable).toBe(false)
    expect(view.members).toEqual([])
  })

  it('편집 링크로 들어온 로그인 사용자는 공대원 목록과 자리별 id를 받는다', async () => {
    await as(B)
    const r = (await q<{ r: { editable: boolean; members: Array<{ user_id: string; nickname: string }>; assignments: Array<{ position: string; member_user_id: string | null }> } }>(`select public.get_shared_roster($1) as r`, [EDIT]))[0].r
    expect(r.editable).toBe(true)
    expect(r.members.map((m) => m.nickname).sort()).toEqual(['모그리사랑', '은빛서리', '카벙클', '푸른칼날'].sort())
    expect(r.assignments.find((a) => a.position === 'MT')?.member_user_id).toBe(A)
  })

  it('공대원이 아닌 로그인 사용자가 저장하면 반영되고 이력에 누가 했는지 남는다', async () => {
    await as(B)
    await q(`select public.save_shared_roster($1, $2::jsonb)`, [EDIT, roster(
      { position_code: 'MT', member_user_id: A, job_code: 'PLD' }, { position_code: 'H1', member_user_id: C, job_code: 'WHM' })])
    await as(A)
    expect((await q(`select 1 from public.roster_assignments where schedule_id = $1`, [SCH])).length).toBe(2)
    const h = (await q<{ actor_id: string; detail: { editor: string } }>(`select actor_id, detail from public.schedule_history where schedule_id = $1 and action = 'roster.save_shared'`, [SCH]))
    expect(h).toHaveLength(1)
    expect(h[0].actor_id).toBe(B)
    expect(h[0].detail.editor).toBe('검은방패')
    const audit = await q<{ actor_id: string }>(`select actor_id from public.audit_logs where action = 'roster.save_shared'`)
    expect(audit[0].actor_id).toBe(B)
  })

  it('다른 공대 사람을 자리에 넣을 수 없다', async () => {
    await as(C)
    await expect(q(`select public.save_shared_roster($1, $2::jsonb)`, [EDIT, roster({ position_code: 'MT', member_user_id: B })])).rejects.toThrow(/not a member/)
  })

  it('로그인하지 않으면 저장할 수 없고, 보기 링크로도 저장할 수 없다', async () => {
    await as(null)
    await expect(q(`select public.save_shared_roster($1, '[]'::jsonb)`, [EDIT])).rejects.toThrow(/permission denied|forbidden/)
    await as(B)
    await expect(q(`select public.save_shared_roster($1, '[]'::jsonb)`, [VIEW])).rejects.toThrow(/share not found/)
    await expect(q(`select public.save_shared_roster('nope', '[]'::jsonb)`)).rejects.toThrow(/share not found/)
  })

  it('편집 링크만 닫을 수 있고, 닫으면 저장이 거부된다', async () => {
    await as(A)
    await q(`select public.revoke_roster_share($1, true)`, [SCH])
    await as(B)
    await expect(q(`select public.save_shared_roster($1, '[]'::jsonb)`, [EDIT])).rejects.toThrow(/share not found/)
    await expect(q(`select public.get_shared_roster($1)`, [VIEW])).resolves.toBeTruthy()
    await as(A)
    EDIT = (await q<{ t: string }>(`select public.create_roster_share($1, 168, true) as t`, [SCH]))[0].t
  })

  it('취소된 일정에는 저장할 수 없다', async () => {
    await as(A)
    await q(`select public.set_schedule_cancelled($1, true, '취소')`, [SCH])
    await as(B)
    await expect(q(`select public.save_shared_roster($1, '[]'::jsonb)`, [EDIT])).rejects.toThrow(/schedule closed/)
    expect((await q<{ r: { editable: boolean } }>(`select public.get_shared_roster($1) as r`, [EDIT]))[0].r.editable).toBe(false)
  })

  it('한 링크로 1시간에 60번까지만 저장할 수 있다', async () => {
    await as(A)
    await q(`select public.set_schedule_cancelled($1, false, null)`, [SCH])
    await admin()
    const share = (await q<{ id: string }>(`select id from public.roster_shares where token = $1`, [EDIT]))[0].id
    await q(`insert into public.schedule_history (schedule_id, party_id, actor_id, action, detail)
             select $1, $2, $3, 'roster.save_shared', jsonb_build_object('share', $4::text) from generate_series(1, 60)`, [SCH, P1, B, share])
    await as(B)
    await expect(q(`select public.save_shared_roster($1, '[]'::jsonb)`, [EDIT])).rejects.toThrow(/too many edits/)
  })
})
