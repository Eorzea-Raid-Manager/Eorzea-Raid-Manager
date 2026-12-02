// 추가 알림, 초대 링크 미리보기, 캘린더 구독 (PGlite)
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







const hrs = (n: number) => new Date(Date.now() + n * 36e5).toISOString()
const mkSchedule = async (party: string, startH: number, deadlineH: number | null = null) =>
  (await q<{ id: string }>(
    `insert into public.schedules (party_id, title, content_type, start_at, end_at, attendance_deadline, created_by)
     values ($1, '테스트 일정', 'SAVAGE', $2, $3, $4, $5) returning id`,
    [party, hrs(startH), hrs(startH + 3), deadlineH === null ? null : hrs(deadlineH), A]))[0].id

describe('참석 응답 알림', () => {
  it('3시간 전 재알림: 24시간 알림이 나간 지 1시간 이상 지났고 아직 응답이 없을 때 한 번만', async () => {
    await admin()
    await q(`update public.party_members set joined_at = now() - interval '30 days' where party_id = $1`, [P1])
    const s = await mkSchedule(P1, 2)
    await q(`select private.run_reminders()`)
    // 방금 24시간 알림이 나갔으므로 재알림은 아직 없다
    expect(await q(`select 1 from public.attendance_reminders where schedule_id = $1 and kind = 'UNRESPONDED_FINAL'`, [s])).toEqual([])
    await q(`update public.attendance_reminders set created_at = now() - interval '2 hours' where schedule_id = $1 and kind = 'UNRESPONDED'`, [s])
    await q(`insert into public.schedule_attendance (party_id, schedule_id, user_id, status) values ($1, $2, $3, 'AVAILABLE')`, [P1, s, C])
    await q(`delete from public.notifications`)
    await q(`select private.run_reminders()`)
    const toMembers = await q<{ user_id: string }>(`select user_id from public.notifications where title like '곧 시작해요, 응답이 필요해요%'`)
    expect(toMembers.map((r) => r.user_id).sort()).toEqual([A, D, E, Z].filter((u) => u !== Z).sort())
    // 공대장·권한 있는 부공대장에게 미응답 요약
    const summary = await q<{ user_id: string }>(`select user_id from public.notifications where title like '미응답 %'`)
    expect(summary.map((r) => r.user_id)).toContain(A)
    // 두 번 돌려도 중복 알림이 없다
    await q(`select private.run_reminders()`)
    expect(await q(`select 1 from public.notifications where title like '곧 시작해요, 응답이 필요해요%'`)).toHaveLength(toMembers.length)
  })

  it('응답 마감 6시간 전 알림은 미응답자에게만 한 번', async () => {
    await admin()
    await q(`delete from public.notifications`)
    const s = await mkSchedule(P1, 30, 4)
    await q(`insert into public.schedule_attendance (party_id, schedule_id, user_id, status) values ($1, $2, $3, 'UNAVAILABLE')`, [P1, s, C])
    await q(`select private.run_reminders()`)
    const got = await q<{ user_id: string }>(`select user_id from public.notifications where title like '응답 마감이 다가와요%'`)
    expect(got.map((r) => r.user_id)).not.toContain(C)
    expect(got.map((r) => r.user_id)).toContain(E)
    await q(`select private.run_reminders()`)
    expect(await q(`select 1 from public.notifications where title like '응답 마감이 다가와요%'`)).toHaveLength(got.length)
  })

  it('마감이 지났거나 취소된 일정에는 보내지 않는다', async () => {
    await admin()
    await q(`delete from public.notifications`)
    const s = await mkSchedule(P1, 20, -1)
    await q(`update public.schedules set is_cancelled = true where id = $1`, [await mkSchedule(P1, 1)])
    await q(`select private.run_reminders()`)
    expect(await q(`select 1 from public.notifications where kind = 'ATTENDANCE_REMINDER' and link like '%' || $1`, [s])).toEqual([])
  })
})

describe('초대 링크 미리보기', () => {
  it('유효한 링크는 이름·인원만, 폐기된 링크는 아무것도 주지 않는다', async () => {
    await as(A)
    const inv = (await q<{ token: string; id: string }>(`select * from public.create_invite($1, 72, null)`, [P1]))[0]
    await as(null)
    const ok = await q<Record<string, unknown>>(`select * from public.invite_og($1)`, [inv.token])
    expect(ok).toHaveLength(1)
    expect(ok[0].name).toBe('P1')
    expect(Object.keys(ok[0]).sort()).toEqual(['max_members', 'member_count', 'name', 'type'])
    expect(await q(`select * from public.invite_og('nope')`)).toEqual([])
    await as(A)
    await q(`select public.revoke_invite($1)`, [inv.id])
    await as(null)
    expect(await q(`select * from public.invite_og($1)`, [inv.token])).toEqual([])
  })
})

describe('캘린더 구독', () => {
  it('내 토큰은 항상 같고, 다시 발급하면 이전 주소가 막힌다', async () => {
    await as(C)
    const t1 = (await q<{ t: string }>(`select public.my_calendar_token() as t`))[0].t
    const t2 = (await q<{ t: string }>(`select public.my_calendar_token() as t`))[0].t
    expect(t1).toBe(t2)
    expect(t1).toMatch(/^[0-9a-f]{64}$/)
    const t3 = (await q<{ t: string }>(`select public.rotate_calendar_token() as t`))[0].t
    expect(t3).not.toBe(t1)
    await as(null)
    await expect(q(`select public.get_calendar_feed($1)`, [t1])).rejects.toThrow(/feed not found/)
    expect((await q<{ f: unknown[] }>(`select public.get_calendar_feed($1) as f`, [t3]))[0].f.length).toBeGreaterThan(0)
  })

  it('내 공대 일정만, 내 참석 상태와 함께 들어 있다', async () => {
    await as(C)
    const t = (await q<{ t: string }>(`select public.my_calendar_token() as t`))[0].t
    await as(null)
    const feed = (await q<{ f: Array<{ party: string; my_status: string; title: string }> }>(`select public.get_calendar_feed($1) as f`, [t]))[0].f
    expect(feed.every((e) => e.party === 'P1')).toBe(true)
    expect(feed.some((e) => e.my_status === 'AVAILABLE')).toBe(true)
    await as(B)
    const tb = (await q<{ t: string }>(`select public.my_calendar_token() as t`))[0].t
    await as(null)
    const other = (await q<{ f: unknown[] }>(`select public.get_calendar_feed($1) as f`, [tb]))[0].f
    expect(other).toEqual([])
  })

  it('토큰 테이블은 직접 읽을 수 없다', async () => {
    await as(null)
    await expect(q(`select * from public.calendar_tokens`)).rejects.toThrow(/permission denied/)
    await as(C)
    await expect(q(`select * from public.calendar_tokens`)).rejects.toThrow(/permission denied/)
    await expect(q(`select public.get_calendar_feed('x')`)).rejects.toThrow(/feed not found/)
  })
})
