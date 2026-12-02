// Phase 3-D 통합 테스트: 디스코드 연동·대기열·자동 리마인더 (PGlite, Docker 불필요)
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




const HOOK = 'https://discord.com/api/webhooks/123456789/abcDEF_ghi-123'
const asService = async () => {
  await pg.exec('reset role')
  await pg.exec('set role service_role')
}
const deliveries = async () => { await admin(); return q<{ kind: string; content: string; status: string; attempts: number }>(`select kind, content, status, attempts from public.notification_deliveries order by created_at, kind`) }
const clearQueue = async () => { await admin(); await q(`delete from public.notification_deliveries`) }

describe('웹훅 설정 권한', () => {
  it('공대원·부공대장(기본)은 설정할 수 없다', async () => {
    await as(C)
    await expect(q(`select public.save_discord_integration($1, $2, true)`, [P1, HOOK])).rejects.toThrow(/forbidden/)
    await as(D)
    await expect(q(`select public.save_discord_integration($1, $2, true)`, [P1, HOOK])).rejects.toThrow(/forbidden/)
  })

  it('디스코드 웹훅 주소 형식만 받는다', async () => {
    await as(A)
    await expect(q(`select public.save_discord_integration($1, 'https://evil.example.com/api/webhooks/1/a', true)`, [P1])).rejects.toThrow(/check/)
    await expect(q(`select public.save_discord_integration($1, 'http://discord.com/api/webhooks/1/a', true)`, [P1])).rejects.toThrow(/check/)
    await q(`select public.save_discord_integration($1, $2, true)`, [P1, HOOK])
  })

  it('주소는 클라이언트가 읽을 수 없고, 상태에는 끝 4자리만 나온다', async () => {
    await as(A)
    await expect(q(`select webhook_url from public.discord_integrations`)).rejects.toThrow(/permission denied/)
    await expect(q(`select public.dispatch_claim(5)`)).rejects.toThrow(/permission denied/)
    const st = (await q<{ configured: boolean; enabled: boolean; hint: string }>(`select * from public.get_discord_status($1)`, [P1]))[0]
    expect(st).toEqual({ configured: true, enabled: true, hint: '…-123' })
    await as(C)
    await expect(q(`select * from public.get_discord_status($1)`, [P1])).rejects.toThrow(/forbidden/)
  })

  it('권한을 켠 부공대장은 설정할 수 있다', async () => {
    await as(A)
    await q(`select public.set_sub_leader_permissions($1, '{"DISCORD_NOTIFY": true}'::jsonb)`, [P1])
    await as(D)
    await q(`select public.save_discord_integration($1, '', false)`, [P1])
    await q(`select public.save_discord_integration($1, '', true)`, [P1])
  })
})

describe('대기열', () => {
  it('공지·일정·취소·클리어가 대기열에 쌓이고, 연동이 꺼져 있으면 쌓이지 않는다', async () => {
    await clearQueue()
    await as(A)
    await q(`select public.save_announcement($1, null, '공지', '모두 확인해 주세요')`, [P1])
    const sid = (await q<{ id: string }>(`select public.create_schedule($1, '영식 4층', 'SAVAGE'::public.party_type, '2030-03-04T11:00:00Z', '2030-03-04T14:00:00Z') as id`, [P1]))[0].id
    await q(`select public.set_schedule_cancelled($1, true, '사정')`, [sid])
    const d = await deliveries()
    expect(d.map((x) => x.kind)).toEqual(expect.arrayContaining(['ANNOUNCEMENT', 'SCHEDULE_NEW', 'SCHEDULE_CANCELLED']))
    expect(d.find((x) => x.kind === 'SCHEDULE_NEW')!.content).toContain('03/04 20:00 (KST)')
    expect(d.find((x) => x.kind === 'SCHEDULE_CANCELLED')!.content).toContain('사유: 사정')

    await clearQueue()
    await as(A)
    await q(`select public.save_discord_integration($1, '', false)`, [P1])
    await q(`select public.save_announcement($1, null, '조용히', 'x')`, [P1])
    expect(await deliveries()).toHaveLength(0)
    await q(`select public.save_discord_integration($1, '', true)`, [P1])
  })

  it('다른 공대의 알림은 쌓이지 않는다', async () => {
    await clearQueue()
    await as(B)
    await q(`select public.save_announcement($1, null, 'P2 공지', 'x')`, [P2])
    expect(await deliveries()).toHaveLength(0)
  })

  it('전송 내역은 권한 있는 사람만 본다', async () => {
    await as(A)
    await q(`select public.save_announcement($1, null, '내역', 'x')`, [P1])
    expect((await q(`select * from public.notification_deliveries`)).length).toBeGreaterThan(0)
    await as(C)
    expect(await q(`select * from public.notification_deliveries`)).toHaveLength(0)
    await as(B)
    expect(await q(`select * from public.notification_deliveries`)).toHaveLength(0)
  })
})

describe('전송기', () => {
  it('claim → 성공 보고', async () => {
    await clearQueue()
    await as(A)
    await q(`select public.save_announcement($1, null, '전송', 'x')`, [P1])
    await asService()
    const got = await q<{ id: string; content: string; webhook_url: string }>(`select * from public.dispatch_claim(10)`)
    expect(got).toHaveLength(1)
    expect(got[0].webhook_url).toBe(HOOK)
    expect(await q(`select * from public.dispatch_claim(10)`)).toHaveLength(0) // 임대 중
    await q(`select public.dispatch_report($1, true)`, [got[0].id])
    expect((await deliveries())[0].status).toBe('SENT')
  })

  it('실패하면 늦춰서 재시도하고 5번 실패하면 FAILED, 수동 재시도로 되살린다', async () => {
    await clearQueue()
    await as(A)
    await q(`select public.save_announcement($1, null, '실패', 'x')`, [P1])
    await admin()
    const id = (await q<{ id: string }>(`select id from public.notification_deliveries`))[0].id
    await asService()
    for (let i = 0; i < 5; i++) {
      await q(`select public.dispatch_report($1, false, 'HTTP 500')`, [id])
    }
    let d = await deliveries()
    expect(d[0]).toMatchObject({ status: 'FAILED', attempts: 5 })
    await as(C)
    await expect(q(`select public.retry_delivery($1)`, [id])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.retry_delivery($1)`, [id])
    d = await deliveries()
    expect(d[0]).toMatchObject({ status: 'PENDING', attempts: 0 })
  })

  it('1~4번째 실패는 PENDING으로 남는다', async () => {
    await clearQueue()
    await as(A)
    await q(`select public.save_announcement($1, null, '재시도', 'x')`, [P1])
    await admin()
    const id = (await q<{ id: string }>(`select id from public.notification_deliveries`))[0].id
    await asService()
    await q(`select public.dispatch_report($1, false, 'timeout')`, [id])
    expect((await deliveries())[0]).toMatchObject({ status: 'PENDING', attempts: 1 })
  })
})

describe('자동 리마인더', () => {
  const soon = (h: number) => [new Date(Date.now() + h * 36e5).toISOString(), new Date(Date.now() + (h + 2) * 36e5).toISOString()]

  it('24시간 안 일정은 미응답자에게만 알리고, 한 번만 보낸다', async () => {
    await clearQueue()
    await admin()
    await q(`update public.party_members set joined_at = now() - interval '30 days' where party_id = $1`, [P1])
    const [s, e] = soon(10)
    const sid = (await q<{ id: string }>(`insert into public.schedules (party_id, title, content_type, start_at, end_at, created_by)
      values ($1, '리마인더 대상', 'SAVAGE', $2, $3, $4) returning id`, [P1, s, e, A]))[0].id
    await q(`delete from public.notifications`)
    await q(`insert into public.schedule_attendance (party_id, schedule_id, user_id, status) values ($1, $2, $3, 'AVAILABLE')`, [P1, sid, C])
    await clearQueue()
    await q(`select private.run_reminders()`)
    const n = await q<{ user_id: string; kind: string }>(`select user_id, kind from public.notifications where kind = 'ATTENDANCE_REMINDER'`)
    expect(n.map((x) => x.user_id).sort()).toEqual([A, D, E].sort())
    const d = await deliveries()
    expect(d.filter((x) => x.kind === 'ATTENDANCE_REMINDER')).toHaveLength(1)
    expect(d.find((x) => x.kind === 'ATTENDANCE_REMINDER')!.content).toContain('미응답: ')
    expect(d.find((x) => x.kind === 'ATTENDANCE_REMINDER')!.content).not.toContain('모그리사랑')
    await q(`select private.run_reminders()`)
    expect((await q(`select 1 from public.notifications where kind = 'ATTENDANCE_REMINDER'`))).toHaveLength(3)
  })

  it('마감됐거나 취소됐거나 먼 일정은 리마인더 대상이 아니다', async () => {
    await admin()
    await q(`delete from public.attendance_reminders`)
    await q(`delete from public.schedules where title <> '리마인더 대상'`)
    await q(`delete from public.schedules where title = '리마인더 대상'`)
    const [s, e] = soon(10)
    const [fs, fe] = soon(48)
    await q(`insert into public.schedules (party_id, title, content_type, start_at, end_at, created_by, attendance_deadline) values ($1, '마감', 'SAVAGE', $2, $3, $4, now() - interval '1 hour')`, [P1, s, e, A])
    await q(`insert into public.schedules (party_id, title, content_type, start_at, end_at, created_by, is_cancelled) values ($1, '취소', 'SAVAGE', $2, $3, $4, true)`, [P1, s, e, A])
    await q(`insert into public.schedules (party_id, title, content_type, start_at, end_at, created_by) values ($1, '먼 일정', 'SAVAGE', $2, $3, $4)`, [P1, fs, fe, A])
    expect(Number((await q<{ n: string }>(`select private.run_reminders() as n`))[0].n)).toBe(0)
  })

  it('1시간 안 일정은 참석 응답자에게 곧 시작을 알린다', async () => {
    await admin()
    await q(`delete from public.schedules`)
    await q(`delete from public.notifications`)
    const [s, e] = soon(0.5)
    const sid = (await q<{ id: string }>(`insert into public.schedules (party_id, title, content_type, start_at, end_at, created_by)
      values ($1, '임박', 'SAVAGE', $2, $3, $4) returning id`, [P1, s, e, A]))[0].id
    await q(`insert into public.schedule_attendance (party_id, schedule_id, user_id, status) values ($1, $2, $3, 'AVAILABLE'), ($1, $2, $4, 'UNAVAILABLE')`, [P1, sid, C, E])
    await clearQueue()
    await q(`select private.run_reminders()`)
    const soonN = await q<{ user_id: string }>(`select user_id from public.notifications where kind = 'SCHEDULE_SOON'`)
    expect(soonN.map((x) => x.user_id)).toEqual([C])
    expect((await deliveries()).some((x) => x.kind === 'SCHEDULE_SOON')).toBe(true)
  })

  it('클라이언트는 리마인더를 직접 실행할 수 없다', async () => {
    await as(A)
    await expect(q(`select public.dispatch_run_reminders()`)).rejects.toThrow(/permission denied/)
    await expect(q(`select private.run_reminders()`)).rejects.toThrow(/permission denied/)
  })
})
