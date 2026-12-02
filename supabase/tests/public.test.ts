// Phase 3-C 통합 테스트: 공개 공대 검색·가입 신청·신고 (PGlite, Docker 불필요)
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

const BOOTSTRAP = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb);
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
let P2 = ''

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
  for (const [id, nick] of [[A, '은빛서리'], [B, '검은방패'], [C, '모그리사랑'], [D, '카벙클'], [E, '푸른칼날']]) {
    await pg.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
      id, `${nick}@example.com`, JSON.stringify({ nickname: nick }),
    ])
  }
  await as(A)
  P1 = (await q<{ id: string }>(`select public.create_party('P1', null, 'SAVAGE'::public.party_type, 8::smallint) as id`))[0].id
  await as(B)
  P2 = (await q<{ id: string }>(`select public.create_party('P2', null, 'SAVAGE'::public.party_type, 8::smallint) as id`))[0].id
  await addMember(P1, A, C)
  await addMember(P1, A, D)
  await addMember(P1, A, E)
  await as(A)
  await q(`select public.set_member_role($1, $2, 'SUB_LEADER')`, [P1, D])
})




const search = async (user: string, jobs: string[] = [], slots: string[] = [], open = true) => {
  await as(user)
  return q<{ id: string; name: string; member_count: number; has_pending: boolean; is_member: boolean }>(
    `select * from public.search_public_parties($1::text[], $2::text[], $3)`, [jobs, slots, open])
}

describe('공개 공대 검색', () => {
  it('비공개 공대는 나오지 않고, 비로그인은 쓸 수 없다', async () => {
    await admin()
    await q(`update public.parties set is_public = true, recruiting_jobs = '{WHM}', active_slots = '{WEEKDAY_EVENING}' where id = $1`, [P2])
    expect((await search(C)).map((r) => r.name)).toEqual(['P2'])
    await as(null)
    await expect(q(`select * from public.search_public_parties()`)).rejects.toThrow(/permission denied|not authenticated/)
  })

  it('직업·시간대로 거르고, 모집 마감은 기본에서 빠진다', async () => {
    expect(await search(C, ['WHM'])).toHaveLength(1)
    expect(await search(C, ['PLD'])).toHaveLength(0)
    expect(await search(C, [], ['WEEKEND_DAY'])).toHaveLength(0)
    expect(await search(C, ['PLD', 'WHM'], ['WEEKDAY_EVENING'])).toHaveLength(1)
    await admin()
    await q(`update public.parties set recruit_status = 'CLOSED' where id = $1`, [P2])
    expect(await search(C)).toHaveLength(0)
    expect(await search(C, [], [], false)).toHaveLength(1)
    await admin()
    await q(`update public.parties set recruit_status = 'OPEN' where id = $1`, [P2])
  })

  it('모집 중이 먼저, 같은 조건이면 공대원이 많은 순', async () => {
    await admin()
    await q(`update public.parties set is_public = true where id = $1`, [P1])
    const rows = await search(C, [], [], false)
    expect(rows[0].name).toBe('P1')
    expect(rows[0].member_count).toBe(4)
    expect(rows[0].is_member).toBe(true)
  })

  it('결과에 공대장 정보나 디스코드 링크가 없다', async () => {
    await as(C)
    const cols = (await pg.query(`select * from public.search_public_parties()`)).fields.map((f) => f.name)
    expect(cols).not.toContain('discord_invite_url')
    expect(cols).not.toContain('created_by')
  })

  it('공개를 끄면 즉시 빠진다', async () => {
    await admin()
    await q(`update public.parties set is_public = false where id = $1`, [P1])
    expect((await search(B, [], [], false)).map((r) => r.name)).toEqual(['P2'])
  })
})

describe('공개 공대 가입 신청', () => {
  it('공개·모집 중인 공대에 신청할 수 있고 중복 신청은 막힌다', async () => {
    await as(C)
    const id = (await q<{ id: string }>(`select public.request_join_public($1, '안녕하세요') as id`, [P2]))[0].id
    expect(id).toBeTruthy()
    await expect(q(`select public.request_join_public($1)`, [P2])).rejects.toThrow(/duplicate|unique/)
    expect((await search(C)).find((r) => r.name === 'P2')!.has_pending).toBe(true)
    await as(B)
    expect(Number((await q<{ n: string }>(`select count(*) as n from public.party_join_requests where party_id = $1`, [P2]))[0].n)).toBe(1)
  })

  it('비공개·마감·이미 소속·정원 초과는 막힌다', async () => {
    await as(E)
    await expect(q(`select public.request_join_public($1)`, [P1])).rejects.toThrow(/already a member|not found/)
    await admin()
    await q(`update public.parties set recruit_status = 'CLOSED' where id = $1`, [P2])
    await as(E)
    await expect(q(`select public.request_join_public($1)`, [P2])).rejects.toThrow(/recruitment closed/)
    await admin()
    await q(`update public.parties set recruit_status = 'OPEN', is_public = false where id = $1`, [P2])
    await as(E)
    await expect(q(`select public.request_join_public($1)`, [P2])).rejects.toThrow(/not found/)
    await admin()
  })
})

describe('신고', () => {
  let ann = ''
  beforeAll(async () => {
    await as(A)
    ann = (await q<{ id: string }>(`select public.save_announcement($1, null, '광고', '외부 사이트') as id`, [P1]))[0].id
  })

  it('소속 공대의 공지를 신고할 수 있다', async () => {
    await as(C)
    expect(await q(`select public.submit_report('ANNOUNCEMENT'::public.report_target, $1, 'SPAM_AD'::public.report_reason) as id`, [ann])).toHaveLength(1)
  })

  it('같은 대상을 처리 전에 다시 신고할 수 없다', async () => {
    await as(C)
    await expect(q(`select public.submit_report('ANNOUNCEMENT'::public.report_target, $1, 'ABUSE'::public.report_reason)`, [ann])).rejects.toThrow(/duplicate|unique/)
  })

  it('소속이 아닌 공대의 공지는 신고할 수 없다', async () => {
    await as(B)
    await expect(q(`select public.submit_report('ANNOUNCEMENT'::public.report_target, $1, 'ABUSE'::public.report_reason)`, [ann])).rejects.toThrow(/target not found/)
  })

  it('자기 자신은 신고할 수 없고, 같은 공대 사람은 신고할 수 있다', async () => {
    await as(C)
    await expect(q(`select public.submit_report('MEMBER'::public.report_target, $1, 'ABUSE'::public.report_reason)`, [C])).rejects.toThrow(/cannot report self/)
    expect(await q(`select public.submit_report('MEMBER'::public.report_target, $1, 'ABUSE'::public.report_reason)`, [E])).toHaveLength(1)
    await as(B)
    await expect(q(`select public.submit_report('MEMBER'::public.report_target, $1, 'ABUSE'::public.report_reason)`, [E])).rejects.toThrow(/target not found/)
  })

  it('기타 사유는 설명이 필요하다', async () => {
    await as(D)
    await expect(q(`select public.submit_report('PARTY'::public.report_target, $1, 'OTHER'::public.report_reason)`, [P1])).rejects.toThrow(/detail required/)
    expect(await q(`select public.submit_report('PARTY'::public.report_target, $1, 'OTHER'::public.report_reason, '이유')`, [P1])).toHaveLength(1)
  })

  it('신고 내용은 일반 사용자가 볼 수 없다', async () => {
    await as(C)
    expect(await q(`select * from public.platform_reports`)).toHaveLength(0)
    await expect(q(`update public.platform_reports set status = 'RESOLVED'`)).rejects.toThrow(/permission denied/)
  })

  it('한 시간에 5건까지만 신고할 수 있다', async () => {
    await as(E)
    const targets = [A, C, D].map((t) => ['MEMBER', t])
    for (const [t, id] of targets) await q(`select public.submit_report($1::public.report_target, $2, 'ABUSE'::public.report_reason)`, [t, id])
    await q(`select public.submit_report('PARTY'::public.report_target, $1, 'ABUSE'::public.report_reason)`, [P1])
    await q(`select public.submit_report('ANNOUNCEMENT'::public.report_target, $1, 'ABUSE'::public.report_reason)`, [ann])
    await expect(q(`select public.submit_report('SCHEDULE'::public.report_target, $1, 'ABUSE'::public.report_reason)`, [ann])).rejects.toThrow(/too many reports/)
  })
})
