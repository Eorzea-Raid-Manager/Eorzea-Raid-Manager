// 준비 확인 보내기: 권한, 대상, 알림 설정, 쿨다운 (PGlite)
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
let S = ''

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
  await addMember(P1, A, C)
  await addMember(P1, A, D)
  await addMember(P1, A, E)
  await as(A)
  await q(`select public.set_member_role($1, $2, 'SUB_LEADER')`, [P1, D])
  S = (await q<{ id: string }>(
    `select public.create_schedule($1, '영웅 4층', 'SAVAGE'::public.party_type, now() + interval '2 days', now() + interval '2 days 3 hours') as id`, [P1]))[0].id
})

const inbox = async (user: string) => (await admin(), await q<{ title: string; kind: string }>(
  `select title, kind from public.notifications where user_id = $1 and title like '준비 확인:%'`, [user]))

describe('준비 확인 보내기', () => {
  it('일반 공대원은 보낼 수 없다', async () => {
    await as(C)
    await expect(q(`select * from public.send_ready_check($1)`, [S])).rejects.toThrow(/forbidden/)
  })

  it('참석 관리 권한이 없는 부공대장도 보낼 수 없다', async () => {
    await as(A)
    await q(`select public.set_sub_leader_permissions($1, '{"ATTENDANCE_MANAGE": false}'::jsonb)`, [P1])
    await as(D)
    await expect(q(`select * from public.send_ready_check($1)`, [S])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.set_sub_leader_permissions($1, '{"ATTENDANCE_MANAGE": true}'::jsonb)`, [P1])
  })

  it('응답하지 않은 사람에게만, 보낸 사람을 빼고 알림을 만든다', async () => {
    await as(C)
    await q(`select public.respond_attendance($1, 'AVAILABLE')`, [S])
    await as(A)
    const r = (await q<{ pending_count: number; notified_count: number }>(`select * from public.send_ready_check($1)`, [S]))[0]
    // 공대장 A는 빠지고, 응답한 C도 빠진다 → D, E
    expect(r.pending_count).toBe(2)
    expect(r.notified_count).toBe(2)
    expect(await inbox(D)).toHaveLength(1)
    expect(await inbox(E)).toHaveLength(1)
    expect(await inbox(C)).toHaveLength(0)
    expect(await inbox(A)).toHaveLength(0)
    expect((await inbox(D))[0].kind).toBe('ATTENDANCE_REMINDER')
  })

  it('1시간 안에 다시 보낼 수 없다', async () => {
    await as(A)
    await expect(q(`select * from public.send_ready_check($1)`, [S])).rejects.toThrow(/too many ready checks/)
  })

  it('전송 기록은 참석 관리 권한자만 읽는다', async () => {
    await as(A)
    expect(await q(`select id from public.ready_check_log where schedule_id = $1`, [S])).toHaveLength(1)
    await as(C)
    expect(await q(`select id from public.ready_check_log where schedule_id = $1`, [S])).toHaveLength(0)
  })

  it('1시간이 지나면 다시 보낼 수 있고, 알림을 끈 사람은 대기 인원에는 세지만 알림은 받지 않는다', async () => {
    await admin()
    await q(`update public.ready_check_log set sent_at = now() - interval '2 hours' where schedule_id = $1`, [S])
    await as(E)
    await q(`select public.set_muted_notifications(array['ATTENDANCE_REMINDER'])`)
    await as(A)
    const r = (await q<{ pending_count: number; notified_count: number }>(`select * from public.send_ready_check($1)`, [S]))[0]
    expect(r.pending_count).toBe(2)
    expect(r.notified_count).toBe(1)
    expect(await inbox(D)).toHaveLength(2)
    expect(await inbox(E)).toHaveLength(1)
  })

  it('감사 기록이 남는다', async () => {
    await admin()
    const rows = await q<{ action: string }>(`select action from public.audit_logs where party_id = $1 and action = 'schedule.ready_check'`, [P1])
    expect(rows).toHaveLength(2)
  })

  it('취소된 일정과 이미 끝난 일정에는 보낼 수 없다', async () => {
    await as(A)
    const S2 = (await q<{ id: string }>(
      `select public.create_schedule($1, '취소될 일정', 'SAVAGE'::public.party_type, now() + interval '3 days', now() + interval '3 days 2 hours') as id`, [P1]))[0].id
    await q(`select public.set_schedule_cancelled($1, true, null)`, [S2])
    await expect(q(`select * from public.send_ready_check($1)`, [S2])).rejects.toThrow(/schedule cancelled/)
    await admin()
    await q(`update public.schedules set is_cancelled = false, start_at = now() - interval '3 hours', end_at = now() - interval '1 hour' where id = $1`, [S2])
    await as(A)
    await expect(q(`select * from public.send_ready_check($1)`, [S2])).rejects.toThrow(/schedule ended/)
  })

  it('응답이 마감된 일정에는 보낼 수 없다', async () => {
    await as(A)
    const S3 = (await q<{ id: string }>(
      `select public.create_schedule($1, '마감 일정', 'SAVAGE'::public.party_type, now() + interval '3 days', now() + interval '3 days 2 hours') as id`, [P1]))[0].id
    await admin()
    await q(`update public.schedules set attendance_deadline = now() - interval '1 minute' where id = $1`, [S3])
    await as(A)
    await expect(q(`select * from public.send_ready_check($1)`, [S3])).rejects.toThrow(/attendance closed/)
  })

  it('다른 공대 사람은 보낼 수 없다', async () => {
    await as(B)
    await expect(q(`select * from public.send_ready_check($1)`, [S])).rejects.toThrow(/forbidden/)
  })
})
