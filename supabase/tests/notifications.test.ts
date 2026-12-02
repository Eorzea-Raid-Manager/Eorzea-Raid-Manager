// Phase 3-B 통합 테스트: 알림 센터 (PGlite, Docker 불필요)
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



const notes = (user: string, kind?: string) => (async () => {
  await as(user)
  return q<{ id: string; kind: string; title: string; read_at: string | null }>(
    `select id, kind, title, read_at from public.notifications ${kind ? `where kind = '${kind}'` : ''} order by created_at`)
})()

describe('알림 생성', () => {
  it('공지를 쓰면 작성자를 뺀 공대원에게 알림이 간다', async () => {
    await as(A)
    await q(`select public.save_announcement($1, null, '이번 주 공지', '내용')`, [P1])
    expect((await notes(C, 'ANNOUNCEMENT')).map((n) => n.title)).toEqual(['새 공지: 이번 주 공지'])
    expect(await notes(A, 'ANNOUNCEMENT')).toHaveLength(0)
    expect(await notes(B, 'ANNOUNCEMENT')).toHaveLength(0)
  })

  it('일정을 만들면 알리고, 반복 일정은 첫 회차만 알린다', async () => {
    await as(A)
    await q(`select public.create_schedule($1, '단발', 'SAVAGE'::public.party_type, $2, $3)`, [P1, '2030-01-07T11:00:00Z', '2030-01-07T14:00:00Z'])
    await q(`select public.create_schedule($1, '반복', 'SAVAGE'::public.party_type, $2, $3, null, null, null, null, 'WEEKLY'::public.recurrence_rule, '{1}'::smallint[])`,
      [P1, '2030-02-04T11:00:00Z', '2030-02-04T14:00:00Z'])
    const n = await notes(C, 'SCHEDULE_NEW')
    expect(n.map((x) => x.title)).toEqual(['새 일정: 단발', '새 일정: 반복'])
  })

  it('일정을 취소하면 알린다', async () => {
    await admin()
    const id = (await q<{ id: string }>(`select id from public.schedules where title = '단발'`))[0].id
    await as(A)
    await q(`select public.set_schedule_cancelled($1, true, '사정')`, [id])
    expect((await notes(E, 'SCHEDULE_CANCELLED'))[0].title).toBe('일정 취소: 단발')
  })

  it('가입 신청은 관리자에게, 결과는 신청자에게 알린다', async () => {
    const F = uid('0f')
    await admin()
    await pg.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, 'f@example.com', '{"nickname":"새내기"}')`, [F])
    await as(A)
    const inv = (await q<{ token: string }>(`select * from public.create_invite($1, 72, null)`, [P1]))[0]
    await as(F)
    const req = (await q<{ r: string }>(`select public.request_join($1, 'hi') as r`, [inv.token]))[0].r
    expect((await notes(A, 'JOIN_REQUEST')).some((n) => n.title.includes('새내기'))).toBe(true)
    // 부공대장은 MEMBER_MANAGE가 기본으로 켜져 있어 함께 받는다
    expect((await notes(D, 'JOIN_REQUEST')).length).toBeGreaterThan(0)
    expect(await notes(C, 'JOIN_REQUEST')).toHaveLength(0)
    await as(A)
    await q(`select public.decide_join_request($1, true)`, [req])
    expect((await notes(F, 'JOIN_APPROVED'))[0].title).toContain('가입이 승인됐어요')
  })

  it('레이드를 클리어하면 모두에게 알린다', async () => {
    await as(A)
    const id = (await q<{ id: string }>(`select public.save_raid_progress($1, null, 'SAVAGE'::public.party_type, '영식', 1::smallint, null, null, 'PROGRESS'::public.raid_status) as id`, [P1]))[0].id
    await q(`select public.record_attempt($1, 'CLEAR'::public.attempt_result)`, [id])
    expect((await notes(C, 'RAID_CLEAR'))[0].title).toBe('영식 1층 클리어!')
    expect((await notes(A, 'RAID_CLEAR'))).toHaveLength(1)
  })
})

describe('알림 권한과 읽음', () => {
  it('남의 알림은 볼 수 없다', async () => {
    await as(B)
    expect(await q(`select * from public.notifications`)).toHaveLength(0)
  })

  it('직접 쓰거나 고칠 수 없다', async () => {
    await as(C)
    await expect(q(`insert into public.notifications (user_id, kind, title) values ($1, 'ANNOUNCEMENT', 'x')`, [C])).rejects.toThrow(/permission denied/)
    await expect(q(`update public.notifications set title = 'x'`)).rejects.toThrow(/permission denied/)
    await expect(q(`delete from public.notifications`)).rejects.toThrow(/permission denied/)
  })

  it('읽음 표시는 내 알림에만 적용된다', async () => {
    const mine = (await notes(C))[0]
    await as(E)
    await q(`select public.mark_notification_read($1)`, [mine.id])
    expect((await notes(C)).find((n) => n.id === mine.id)!.read_at).toBeNull()
    await as(C)
    await q(`select public.mark_notification_read($1)`, [mine.id])
    expect((await notes(C)).find((n) => n.id === mine.id)!.read_at).not.toBeNull()
  })

  it('모두 읽음', async () => {
    await as(C)
    await q(`select public.mark_all_notifications_read()`)
    expect((await notes(C)).every((n) => n.read_at)).toBe(true)
    expect((await notes(E)).some((n) => !n.read_at)).toBe(true)
  })
})
