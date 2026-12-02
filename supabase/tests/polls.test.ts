// 일정 후보 투표, 예비 인원 (PGlite)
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
const opts = (...days: number[]) => JSON.stringify(days.map((d) => ({ start: day(d), end: day(d, 15) })))
const mk = async (user = A, title = '화요일 vs 목요일', o = opts(3, 5)) => {
  await as(user)
  return (await q<{ id: string }>(`select public.create_poll($1, $2, '이번 주 어때요', $3::jsonb) as id`, [P1, title, o]))[0].id
}
const optionIds = async (poll: string) => {
  await admin()
  return (await q<{ id: string }>(`select id from public.schedule_poll_options where poll_id = $1 order by start_at`, [poll])).map((r) => r.id)
}

describe('일정 투표 만들기', () => {
  it('공대장과 일정 권한이 있는 부공대장이 만들 수 있다', async () => {
    expect(await mk(A)).toBeTruthy()
    expect(await mk(D, '부공대장이 만든 투표')).toBeTruthy()
  })

  it('일반 공대원과 다른 공대 사람은 만들 수 없다', async () => {
    await as(C)
    await expect(q(`select public.create_poll($1, 't', null, $2::jsonb)`, [P1, opts(3, 4)])).rejects.toThrow(/forbidden/)
    await as(B)
    await expect(q(`select public.create_poll($1, 't', null, $2::jsonb)`, [P1, opts(3, 4)])).rejects.toThrow(/forbidden/)
  })

  it('후보 수와 시간을 검사한다', async () => {
    await as(A)
    await expect(q(`select public.create_poll($1, 't', null, $2::jsonb)`, [P1, opts(3)])).rejects.toThrow(/invalid options/)
    await expect(q(`select public.create_poll($1, 't', null, $2::jsonb)`, [P1, opts(...Array.from({ length: 11 }, (_, i) => i + 1))])).rejects.toThrow(/invalid options/)
    await expect(q(`select public.create_poll($1, 't', null, $2::jsonb)`, [P1, opts(-1, 3)])).rejects.toThrow(/option in the past/)
    await expect(q(`select public.create_poll($1, ' ', null, $2::jsonb)`, [P1, opts(3, 4)])).rejects.toThrow(/title required/)
    await expect(q(`select public.create_poll($1, 't', null, $2::jsonb)`, [P1, JSON.stringify([{ start: day(3), end: day(3, -1) }, { start: day(4), end: day(4, 3) }])])).rejects.toThrow()
  })

  it('공대원에게 알림이 가고 만든 사람은 제외된다', async () => {
    await admin()
    const rows = await q<{ user_id: string }>(`select user_id from public.notifications where kind = 'POLL_NEW' and title like '%화요일 vs 목요일'`)
    expect(rows.map((r) => r.user_id).sort()).toEqual([C, D, E].sort())
  })

  it('열린 투표는 공대당 5개까지다', async () => {
    await admin()
    await q(`delete from public.schedule_polls`)
    for (let i = 0; i < 5; i++) await mk(A, `투표 ${i}`)
    await as(A)
    await expect(q(`select public.create_poll($1, '여섯째', null, $2::jsonb)`, [P1, opts(3, 4)])).rejects.toThrow(/too many open polls/)
    await admin()
    await q(`delete from public.schedule_polls`)
  })
})

describe('투표하기', () => {
  let poll = ''
  let [o1, o2]: string[] = []
  it('공대원이 응답을 저장하고 바꿀 수 있다', async () => {
    poll = await mk(A, '응답 테스트')
    ;[o1, o2] = await optionIds(poll)
    await as(C)
    await q(`select public.submit_poll_votes($1, $2::jsonb)`, [poll, JSON.stringify({ [o1]: 'YES', [o2]: 'NO' })])
    await q(`select public.submit_poll_votes($1, $2::jsonb)`, [poll, JSON.stringify({ [o2]: 'MAYBE' })])
    const rows = await q<{ option_id: string; answer: string }>(`select option_id, answer from public.schedule_poll_votes where user_id = $1 order by answer`, [C])
    expect(rows.map((r) => r.answer).sort()).toEqual(['MAYBE', 'YES'])
  })

  it('같은 공대 사람은 서로의 응답을 볼 수 있고 다른 공대는 볼 수 없다', async () => {
    await as(E)
    expect((await q(`select * from public.schedule_poll_votes where poll_id = $1`, [poll])).length).toBeGreaterThan(0)
    expect(await q(`select * from public.schedule_polls where id = $1`, [poll])).toHaveLength(1)
    await as(B)
    expect(await q(`select * from public.schedule_poll_votes where poll_id = $1`, [poll])).toHaveLength(0)
    expect(await q(`select * from public.schedule_polls where id = $1`, [poll])).toHaveLength(0)
    expect(await q(`select * from public.schedule_poll_options where poll_id = $1`, [poll])).toHaveLength(0)
  })

  it('다른 공대 사람은 투표할 수 없다', async () => {
    await as(B)
    await expect(q(`select public.submit_poll_votes($1, $2::jsonb)`, [poll, JSON.stringify({ [o1]: 'YES' })])).rejects.toThrow(/poll not found/)
  })

  it('다른 투표의 후보나 잘못된 응답값은 거부한다', async () => {
    const other = await mk(A, '다른 투표')
    const [x] = await optionIds(other)
    await as(C)
    await expect(q(`select public.submit_poll_votes($1, $2::jsonb)`, [poll, JSON.stringify({ [x]: 'YES' })])).rejects.toThrow(/invalid answers/)
    await expect(q(`select public.submit_poll_votes($1, $2::jsonb)`, [poll, JSON.stringify({ [o1]: 'SURE' })])).rejects.toThrow(/invalid answers/)
  })

  it('직접 테이블에 쓸 수 없다', async () => {
    await as(C)
    await expect(q(`insert into public.schedule_poll_votes (option_id, poll_id, user_id, answer) values ($1, $2, $3, 'YES')`, [o1, poll, C])).rejects.toThrow(/permission denied/)
  })
})

describe('마감과 확정', () => {
  it('마감하면 더 이상 투표할 수 없고, 일반 공대원은 마감할 수 없다', async () => {
    const poll = await mk(A, '마감 테스트')
    const [o1] = await optionIds(poll)
    await as(C)
    await expect(q(`select public.close_poll($1)`, [poll])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.close_poll($1)`, [poll])
    await expect(q(`select public.close_poll($1)`, [poll])).rejects.toThrow(/poll closed/)
    await as(C)
    await expect(q(`select public.submit_poll_votes($1, $2::jsonb)`, [poll, JSON.stringify({ [o1]: 'YES' })])).rejects.toThrow(/poll closed/)
  })

  it('확정하면 일정이 만들어지고 두 번 확정할 수 없다', async () => {
    const poll = await mk(A, '확정 테스트')
    const [, o2] = await optionIds(poll)
    await as(C)
    await expect(q(`select public.confirm_poll($1, $2, 'SAVAGE')`, [poll, o2])).rejects.toThrow(/forbidden/)
    await as(A)
    const sid = (await q<{ id: string }>(`select public.confirm_poll($1, $2, 'SAVAGE') as id`, [poll, o2]))[0].id
    const sch = await q<{ title: string; party_id: string }>(`select title, party_id from public.schedules where id = $1`, [sid])
    expect(sch[0]).toEqual({ title: '확정 테스트', party_id: P1 })
    const p = await q<{ status: string; schedule_id: string }>(`select status, schedule_id from public.schedule_polls where id = $1`, [poll])
    expect(p[0]).toEqual({ status: 'CONFIRMED', schedule_id: sid })
    await expect(q(`select public.confirm_poll($1, $2, 'SAVAGE')`, [poll, o2])).rejects.toThrow(/already confirmed/)
  })

  it('다른 투표의 후보로는 확정할 수 없다', async () => {
    const a = await mk(A, '가')
    const b = await mk(A, '나')
    const [ob] = await optionIds(b)
    await as(A)
    await expect(q(`select public.confirm_poll($1, $2, 'SAVAGE')`, [a, ob])).rejects.toThrow(/invalid answers/)
  })

  it('삭제하면 후보와 응답도 함께 사라진다', async () => {
    const poll = await mk(A, '삭제 테스트')
    const [o1] = await optionIds(poll)
    await as(C)
    await q(`select public.submit_poll_votes($1, $2::jsonb)`, [poll, JSON.stringify({ [o1]: 'YES' })])
    await expect(q(`select public.delete_poll($1)`, [poll])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.delete_poll($1)`, [poll])
    await admin()
    expect(await q(`select 1 from public.schedule_poll_options where poll_id = $1`, [poll])).toHaveLength(0)
    expect(await q(`select 1 from public.schedule_poll_votes where poll_id = $1`, [poll])).toHaveLength(0)
  })
})

describe('예비 인원', () => {
  let rid = ''
  it('공대원과 외부 인원을 등록할 수 있다', async () => {
    await as(D)
    rid = (await q<{ id: string }>(`select public.save_reserve($1, null, $2, null, '{WHM,SCH}', '목요일 가능') as id`, [P1, C]))[0].id
    await q(`select public.save_reserve($1, null, null, '친구 모그리', '{BLM}', null)`, [P1])
    const rows = await q<{ user_id: string | null; display_name: string | null }>(`select user_id, display_name from public.party_reserves where party_id = $1 order by created_at`, [P1])
    expect(rows).toEqual([{ user_id: C, display_name: null }, { user_id: null, display_name: '친구 모그리' }])
  })

  it('공대원은 볼 수만 있고 고칠 수 없다', async () => {
    await as(E)
    expect(await q(`select * from public.party_reserves where party_id = $1`, [P1])).toHaveLength(2)
    await expect(q(`select public.save_reserve($1, null, null, '누구', '{}', null)`, [P1])).rejects.toThrow(/forbidden/)
    await expect(q(`select public.delete_reserve($1)`, [rid])).rejects.toThrow(/forbidden/)
    await as(B)
    expect(await q(`select * from public.party_reserves where party_id = $1`, [P1])).toHaveLength(0)
  })

  it('이름이 없거나 공대원이 아니거나 없는 직업이면 거부한다', async () => {
    await as(A)
    await expect(q(`select public.save_reserve($1, null, null, ' ', '{}', null)`, [P1])).rejects.toThrow(/name required/)
    await expect(q(`select public.save_reserve($1, null, $2, null, '{}', null)`, [P1, B])).rejects.toThrow(/must be a member/)
    await expect(q(`select public.save_reserve($1, null, null, '누구', '{XXX}', null)`, [P1])).rejects.toThrow(/invalid job code/)
  })

  it('같은 공대원을 두 번 등록할 수 없다', async () => {
    await as(A)
    await expect(q(`select public.save_reserve($1, null, $2, null, '{}', null)`, [P1, C])).rejects.toThrow(/duplicate/)
  })

  it('수정과 삭제가 된다', async () => {
    await as(A)
    await q(`select public.save_reserve($1, $2, $3, null, '{PLD}', '바뀜')`, [P1, rid, C])
    const r = await q<{ job_codes: string[]; note: string }>(`select job_codes, note from public.party_reserves where id = $1`, [rid])
    expect(r[0]).toEqual({ job_codes: ['PLD'], note: '바뀜' })
    await q(`select public.delete_reserve($1)`, [rid])
    expect(await q(`select 1 from public.party_reserves where id = $1`, [rid])).toHaveLength(0)
  })

  it('공대를 떠난 사람은 예비 명단에서도 빠진다', async () => {
    await as(A)
    await q(`select public.save_reserve($1, null, $2, null, '{}', null)`, [P1, E])
    await as(E)
    await q(`select public.leave_party($1)`, [P1])
    await admin()
    expect(await q(`select 1 from public.party_reserves where user_id = $1`, [E])).toHaveLength(0)
  })

  it('예비 인원은 공대당 20명까지다', async () => {
    await admin()
    await q(`delete from public.party_reserves`)
    await as(A)
    for (let i = 0; i < 20; i++) await q(`select public.save_reserve($1, null, null, $2, '{}', null)`, [P1, `예비${i}`])
    await expect(q(`select public.save_reserve($1, null, null, '스물한째', '{}', null)`, [P1])).rejects.toThrow(/too many reserves/)
  })
})
