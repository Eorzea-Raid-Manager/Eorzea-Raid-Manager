// Phase 3-A 통합 테스트: 레이드 진행·트라이·공지·통계 (PGlite, Docker 불필요)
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
  await q(`select public.create_party('P2', null, 'SAVAGE'::public.party_type, 8::smallint)`)
  await addMember(P1, A, C)
  await addMember(P1, A, D)
  await addMember(P1, A, E)
  await as(A)
  await q(`select public.set_member_role($1, $2, 'SUB_LEADER')`, [P1, D])
})


let RP = ''
describe('레이드 진행', () => {
  it('공대원은 만들 수 없고, 공대장은 만들 수 있다', async () => {
    await as(C)
    await expect(q(`select public.save_raid_progress($1, null, 'SAVAGE'::public.party_type, '영식', 3::smallint, null, null, 'NOT_STARTED'::public.raid_status)`, [P1]))
      .rejects.toThrow(/forbidden/)
    await as(A)
    RP = (await q<{ id: string }>(`select public.save_raid_progress($1, null, 'SAVAGE'::public.party_type, '영식', 3::smallint, null, '클리어', 'NOT_STARTED'::public.raid_status) as id`, [P1]))[0].id
    expect(RP).toBeTruthy()
  })

  it('부공대장은 RAID_EDIT 권한이 켜져야 한다', async () => {
    await as(D)
    await expect(q(`select public.record_attempt($1, 'WIPE'::public.attempt_result)`, [RP])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.set_sub_leader_permissions($1, '{"RAID_EDIT": true}'::jsonb)`, [P1])
    await as(D)
    expect(await q(`select public.record_attempt($1, 'WIPE'::public.attempt_result, '1페이즈') as id`, [RP])).toHaveLength(1)
  })

  it('같은 레이드·층은 중복될 수 없다', async () => {
    await as(A)
    await expect(q(`select public.save_raid_progress($1, null, 'SAVAGE'::public.party_type, '영식', 3::smallint, null, null, 'NOT_STARTED'::public.raid_status)`, [P1]))
      .rejects.toThrow(/duplicate|unique/)
  })

  it('트라이 번호는 서버가 매기고 첫 기록이면 진행 중으로 바뀐다', async () => {
    await as(A)
    await q(`select public.record_attempt($1, 'WIPE'::public.attempt_result, '2페이즈')`, [RP])
    const n = await q<{ attempt_no: number }>(`select attempt_no from public.raid_attempts where raid_progress_id = $1 order by attempt_no`, [RP])
    expect(n.map((r) => r.attempt_no)).toEqual([1, 2])
    expect((await q<{ status: string }>(`select status from public.raid_progress where id = $1`, [RP]))[0].status).toBe('PROGRESS')
  })

  it('클리어 기록은 상태와 클리어 시각을 갱신한다', async () => {
    await as(A)
    await q(`select public.record_attempt($1, 'CLEAR'::public.attempt_result)`, [RP])
    const r = (await q<{ status: string; cleared_at: string | null }>(`select status, cleared_at from public.raid_progress where id = $1`, [RP]))[0]
    expect(r.status).toBe('CLEAR')
    expect(r.cleared_at).not.toBeNull()
  })

  it('상태를 되돌리면 클리어 시각이 지워진다', async () => {
    await as(A)
    await q(`select public.save_raid_progress($1, $2, 'SAVAGE'::public.party_type, '영식', 3::smallint, null, null, 'PROGRESS'::public.raid_status)`, [P1, RP])
    expect((await q<{ cleared_at: string | null }>(`select cleared_at from public.raid_progress where id = $1`, [RP]))[0].cleared_at).toBeNull()
  })

  it('다른 공대의 기록은 볼 수도 고칠 수도 없다', async () => {
    await as(B)
    expect(await q(`select * from public.raid_progress`)).toHaveLength(0)
    await expect(q(`select public.record_attempt($1, 'WIPE'::public.attempt_result)`, [RP])).rejects.toThrow(/forbidden/)
    await expect(q(`select public.delete_raid_progress($1)`, [RP])).rejects.toThrow(/forbidden/)
  })

  it('클라이언트는 테이블에 직접 쓸 수 없다', async () => {
    await as(A)
    await expect(q(`insert into public.raid_progress (party_id, raid_name) values ($1, 'x')`, [P1])).rejects.toThrow(/permission denied/)
    await expect(q(`update public.announcements set title = 'x'`)).rejects.toThrow(/permission denied/)
  })

  it('URL은 http(s)만 허용한다', async () => {
    await as(A)
    await expect(q(`select public.save_raid_progress($1, $2, 'SAVAGE'::public.party_type, '영식', 3::smallint, null, null, 'PROGRESS'::public.raid_status, 'javascript:alert(1)')`, [P1, RP]))
      .rejects.toThrow(/check/)
  })
})

describe('공지', () => {
  let ann = ''
  it('공대원은 쓸 수 없고 공대장은 쓸 수 있다', async () => {
    await as(C)
    await expect(q(`select public.save_announcement($1, null, '제목', '내용')`, [P1])).rejects.toThrow(/forbidden/)
    await as(A)
    ann = (await q<{ id: string }>(`select public.save_announcement($1, null, '제목', '내용') as id`, [P1]))[0].id
    await as(C)
    expect(await q(`select * from public.announcements`)).toHaveLength(1)
  })

  it('고정은 최대 3개', async () => {
    await as(A)
    for (const t of ['a', 'b', 'c']) await q(`select public.save_announcement($1, null, $2, 'x', true)`, [P1, t])
    await expect(q(`select public.set_announcement_pinned($1, true)`, [ann])).rejects.toThrow(/pin limit/)
    await expect(q(`select public.save_announcement($1, null, 'd', 'x', true)`, [P1])).rejects.toThrow(/pin limit/)
  })

  it('수정·삭제와 타 공대 차단', async () => {
    await as(B)
    await expect(q(`select public.delete_announcement($1)`, [ann])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.save_announcement($1, $2, '새 제목', '새 내용')`, [P1, ann])
    expect((await q<{ title: string }>(`select title from public.announcements where id = $1`, [ann]))[0].title).toBe('새 제목')
    await q(`select public.delete_announcement($1)`, [ann])
    expect(await q(`select * from public.announcements where id = $1`, [ann])).toHaveLength(0)
  })
})

describe('통계', () => {
  it('참석률은 응답 없음을 분모에 넣고 취소·미종료 일정은 제외한다', async () => {
    await admin()
    const mk = async (start: string, end: string, cancelled = false) =>
      (await q<{ id: string }>(
        `insert into public.schedules (party_id, title, content_type, start_at, end_at, is_cancelled, created_by)
         values ($1, 't', 'SAVAGE', $2, $3, $4, $5) returning id`, [P1, start, end, cancelled, A]))[0].id
    const past = (d: number) => [new Date(Date.now() - d * 864e5 - 3 * 36e5).toISOString(), new Date(Date.now() - d * 864e5).toISOString()]
    await q(`update public.party_members set joined_at = now() - interval '30 days' where party_id = $1`, [P1])
    const s1 = await mk(past(3)[0], past(3)[1])
    const s2 = await mk(past(2)[0], past(2)[1])
    await mk(past(1)[0], past(1)[1], true)
    await mk(new Date(Date.now() + 864e5).toISOString(), new Date(Date.now() + 2 * 864e5).toISOString())
    await q(`insert into public.schedule_attendance (party_id, schedule_id, user_id, status) values ($5, $1, $2, 'AVAILABLE'), ($5, $3, $2, 'PARTIAL'), ($5, $1, $4, 'UNAVAILABLE')`, [s1, C, s2, E, P1])
    await as(A)
    const st = (await q<{ s: any }>(`select public.party_stats($1, now() - interval '60 days', now() + interval '1 day') as s`, [P1]))[0].s
    expect(st.schedules_total).toBe(2)
    expect(st.schedules_cancelled).toBe(1)
    const c = st.members.find((m: any) => m.user_id === C)
    expect(c.rate).toBe(1)
    const e = st.members.find((m: any) => m.user_id === E)
    expect(e.rate).toBe(0)
    expect(e.unavailable).toBe(1)
    expect(e.pending).toBe(1)
    const a = st.members.find((m: any) => m.user_id === A)
    expect(a.pending).toBe(2)
    expect(st.expected).toBe(8)
  })

  it('가입 전 일정은 대상에서 빠진다', async () => {
    await admin()
    await q(`update public.party_members set joined_at = now() - interval '1 day' where party_id = $1 and user_id = $2`, [P1, C])
    await as(A)
    const st = (await q<{ s: any }>(`select public.party_stats($1, now() - interval '60 days', now() + interval '1 day') as s`, [P1]))[0].s
    expect(st.members.find((m: any) => m.user_id === C).total).toBe(0)
    expect(st.members.find((m: any) => m.user_id === C).rate).toBeNull()
  })

  it('다른 공대 사람은 조회할 수 없다', async () => {
    await as(B)
    await expect(q(`select public.party_stats($1, now() - interval '1 day', now())`, [P1])).rejects.toThrow(/forbidden/)
  })
})
