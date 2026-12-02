// 본인 탈퇴, 신고 처리, 계정 정지, 공대 공개 해제 (PGlite)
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






const submit = (type: string, target: string, reason = 'ABUSE') =>
  q<{ id: string }>(`select public.submit_report($1::public.report_target, $2, $3::public.report_reason, null) as id`, [type, target, reason])

describe('본인 탈퇴', () => {
  it('닉네임이 다르면 거부한다', async () => {
    await as(E)
    await expect(q(`select public.delete_my_account('다른이름')`)).rejects.toThrow(/confirmation mismatch/)
  })

  it('다른 공대원이 있는 공대의 공대장은 먼저 넘겨야 한다', async () => {
    await as(A)
    await expect(q(`select public.delete_my_account('은빛서리')`)).rejects.toThrow(/transfer ownership/)
  })

  it('관리자는 직접 탈퇴할 수 없다', async () => {
    await as(Z)
    await expect(q(`select public.delete_my_account('운영자')`)).rejects.toThrow(/admin cannot/)
  })

  it('비로그인은 호출할 수 없다', async () => {
    await as(null)
    await expect(q(`select public.delete_my_account('x')`)).rejects.toThrow(/permission denied/)
  })

  it('공대원이 탈퇴하면 계정과 소속이 사라진다', async () => {
    await as(E)
    await q(`select public.delete_my_account('푸른칼날')`)
    await admin()
    expect(await q(`select 1 from auth.users where id = $1`, [E])).toHaveLength(0)
    expect(await q(`select 1 from public.party_members where user_id = $1`, [E])).toHaveLength(0)
  })

  it('혼자인 공대의 공대장이 탈퇴하면 공대도 삭제된다', async () => {
    await as(B)
    await q(`select public.delete_my_account('검은방패')`)
    await admin()
    expect(await q(`select 1 from public.parties where name = 'P2'`)).toHaveLength(0)
  })

  it('공대장을 넘긴 뒤에는 탈퇴할 수 있다', async () => {
    await as(A)
    await q(`select public.transfer_ownership($1, $2)`, [P1, D])
    await q(`select public.delete_my_account('은빛서리')`)
    await admin()
    expect(await q(`select 1 from auth.users where id = $1`, [A])).toHaveLength(0)
    const owner = await q<{ user_id: string }>(`select user_id from public.party_members where party_id = $1 and role = 'OWNER'`, [P1])
    expect(owner.map((o) => o.user_id)).toEqual([D])
  })
})

describe('신고 처리', () => {
  let r1 = ''
  it('관리자가 아니면 목록을 볼 수 없다', async () => {
    await as(D)
    await expect(q(`select * from public.admin_list_reports()`)).rejects.toThrow(/forbidden/)
  })

  it('대상 이름과 같은 대상 신고 수를 함께 보여 준다', async () => {
    await as(D); r1 = (await submit('MEMBER', C))[0].id
    await as(Z); await admin()
    // 같은 공대 소속인 다른 사람이 같은 대상을 신고하려면 공대원이어야 하므로, 관리자 권한으로 직접 한 건 더 넣습니다.
    await q(`insert into public.platform_reports (reporter_id, target_type, target_id, party_id, reason) values ($1, 'MEMBER', $2, $3, 'SPAM_AD')`, [Z, C, P1])
    await as(Z)
    const rows = await q<{ id: string; target_label: string; same_target_count: string; reporter_nickname: string; status: string }>(`select * from public.admin_list_reports()`)
    expect(rows).toHaveLength(2)
    expect(rows[0].target_label).toBe('모그리사랑')
    expect(rows.map((r) => r.reporter_nickname).sort()).toEqual(['운영자', '카벙클'])
    expect(Number(rows[0].same_target_count)).toBe(2)
  })

  it('상태로 걸러 본다', async () => {
    await as(Z)
    expect(await q(`select * from public.admin_list_reports('RESOLVED')`)).toHaveLength(0)
    expect(await q(`select * from public.admin_list_reports('OPEN')`)).toHaveLength(2)
  })

  it('처리하면 같은 대상의 열린 신고가 함께 바뀌고 기록이 남는다', async () => {
    await as(Z)
    const n = (await q<{ n: number }>(`select public.admin_set_report_status($1, 'RESOLVED', '경고 조치') as n`, [r1]))[0].n
    expect(n).toBe(2)
    const rows = await q<{ status: string }>(`select * from public.admin_list_reports()`)
    expect(rows.map((r) => r.status)).toEqual(['RESOLVED', 'RESOLVED'])
    const log = await q<{ action: string; after: { reason: string } }>(`select * from public.admin_list_actions()`)
    expect(log[0].action).toBe('admin.report_status')
    expect(log[0].after.reason).toBe('경고 조치')
  })

  it('OPEN으로 되돌리거나 없는 신고는 거부한다', async () => {
    await as(Z)
    await expect(q(`select public.admin_set_report_status($1, 'OPEN')`, [r1])).rejects.toThrow(/invalid status/)
    await expect(q(`select public.admin_set_report_status(gen_random_uuid(), 'RESOLVED')`)).rejects.toThrow(/report not found/)
  })

  it('처리 후에는 같은 사람이 다시 신고할 수 있다', async () => {
    await as(D)
    await expect(submit('MEMBER', C)).resolves.toHaveLength(1)
  })
})

describe('계정 정지', () => {
  it('관리자가 아니면 거부된다', async () => {
    await as(D)
    await expect(q(`select public.admin_set_suspension($1, true, 7, '사유')`, [C])).rejects.toThrow(/forbidden/)
  })

  it('사유 없이, 자신이나 관리자에게는 할 수 없다', async () => {
    await as(Z)
    await expect(q(`select public.admin_set_suspension($1, true, 7, ' ')`, [C])).rejects.toThrow(/reason required/)
    await expect(q(`select public.admin_set_suspension($1, true, 7, '사유')`, [Z])).rejects.toThrow(/yourself/)
    await expect(q(`select public.admin_set_suspension($1, true, 0, '사유')`, [C])).rejects.toThrow(/invalid days/)
  })

  it('정지하면 로그인 금지 시각이 기록되고 목록·신고에 표시된다', async () => {
    await as(Z)
    await q(`select public.admin_set_suspension($1, true, 7, '반복 신고')`, [C])
    await admin()
    const u = await q<{ banned_until: string }>(`select banned_until from auth.users where id = $1`, [C])
    expect(new Date(u[0].banned_until).getTime()).toBeGreaterThan(Date.now() + 6 * 86400_000)
    await as(Z)
    const list = await q<{ id: string; banned_until: string | null }>(`select * from public.admin_list_users()`)
    expect(list.find((r) => r.id === C)!.banned_until).not.toBeNull()
    expect(list.find((r) => r.id === D)!.banned_until).toBeNull()
    const reps = await q<{ target_banned: boolean }>(`select * from public.admin_list_reports()`)
    expect(reps.some((r) => r.target_banned)).toBe(true)
  })

  it('해제하면 다시 풀린다', async () => {
    await as(Z)
    await q(`select public.admin_set_suspension($1, false, null, '오해 해소')`, [C])
    await admin()
    const u = await q<{ banned_until: string | null }>(`select banned_until from auth.users where id = $1`, [C])
    expect(u[0].banned_until).toBeNull()
  })

  it('기간을 비우면 사실상 영구 정지다', async () => {
    await as(Z)
    await q(`select public.admin_set_suspension($1, true, null, '악의적 이용')`, [C])
    await admin()
    const u = await q<{ banned_until: string }>(`select banned_until from auth.users where id = $1`, [C])
    expect(new Date(u[0].banned_until).getFullYear()).toBeGreaterThan(2100)
  })
})

describe('공대 공개 해제', () => {
  it('공개된 공대를 비공개로 돌리고 기록을 남긴다', async () => {
    await admin()
    await q(`update public.parties set is_public = true where id = $1`, [P1])
    await as(D)
    await expect(q(`select public.admin_hide_party($1, '사유')`, [P1])).rejects.toThrow(/forbidden/)
    await as(Z)
    await expect(q(`select public.admin_hide_party($1, ' ')`, [P1])).rejects.toThrow(/reason required/)
    await q(`select public.admin_hide_party($1, '광고성 소개글')`, [P1])
    await admin()
    expect((await q<{ is_public: boolean }>(`select is_public from public.parties where id = $1`, [P1]))[0].is_public).toBe(false)
    await as(Z)
    const log = await q<{ action: string }>(`select * from public.admin_list_actions()`)
    expect(log[0].action).toBe('admin.party_hide')
  })
})
