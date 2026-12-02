// 공대 삭제 유예, 보관 켜기/끄기, 데이터 보관 정책 (PGlite)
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







const day = (n: number) => new Date(Date.now() + n * 864e5).toISOString()

describe('공대 삭제 3일 유예', () => {
  it('공대장만, 공대 이름을 정확히 입력해야 예약된다', async () => {
    await as(D)
    await expect(q(`select public.request_party_deletion($1, 'P1')`, [P1])).rejects.toThrow(/forbidden/)
    await as(A)
    await expect(q(`select public.request_party_deletion($1, '다른이름')`, [P1])).rejects.toThrow(/confirmation mismatch/)
    const at = (await q<{ at: string }>(`select public.request_party_deletion($1, 'P1') as at`, [P1]))[0].at
    const hours = (new Date(at).getTime() - Date.now()) / 36e5
    expect(hours).toBeGreaterThan(71.9)
    expect(hours).toBeLessThan(72.1)
    await expect(q(`select public.request_party_deletion($1, 'P1')`, [P1])).rejects.toThrow(/already scheduled/)
  })

  it('예약되면 보관 상태가 되어 새 일정을 만들 수 없고 공대원에게 알림이 간다', async () => {
    await as(A)
    await expect(q(`select public.create_schedule($1, 'x', 'SAVAGE'::public.party_type, $2, $3)`, [P1, day(2), day(2.1)])).rejects.toThrow(/archived/)
    await as(C)
    const n = await q<{ title: string }>(`select title from public.notifications where party_id = $1 and title like '%삭제%'`, [P1])
    expect(n).toHaveLength(1)
  })

  it('3일 전에는 정리 작업이 지우지 않고, 보관 해제도 막힌다', async () => {
    await admin()
    expect((await q<{ r: { parties: number } }>(`select public.run_retention() as r`))[0].r.parties).toBe(0)
    await as(A)
    await expect(q(`select public.unarchive_party($1)`, [P1])).rejects.toThrow(/pending deletion/)
  })

  it('취소하면 원래대로 돌아온다', async () => {
    await as(D)
    await expect(q(`select public.cancel_party_deletion($1)`, [P1])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.cancel_party_deletion($1)`, [P1])
    const p = (await q<{ archived_at: string | null; deletion_scheduled_at: string | null }>(`select archived_at, deletion_scheduled_at from public.parties where id = $1`, [P1]))[0]
    expect(p.archived_at).toBeNull()
    expect(p.deletion_scheduled_at).toBeNull()
    await expect(q(`select public.cancel_party_deletion($1)`, [P1])).rejects.toThrow(/no deletion scheduled/)
  })

  it('이미 보관된 공대는 취소해도 보관 상태가 유지된다', async () => {
    await as(A)
    await q(`select public.archive_party($1)`, [P1])
    await q(`select public.request_party_deletion($1, 'P1')`, [P1])
    await q(`select public.cancel_party_deletion($1)`, [P1])
    expect((await q<{ a: string | null }>(`select archived_at as a from public.parties where id = $1`, [P1]))[0].a).not.toBeNull()
    await q(`select public.unarchive_party($1)`, [P1])
    expect((await q<{ a: string | null }>(`select archived_at as a from public.parties where id = $1`, [P1]))[0].a).toBeNull()
  })

  it('유예가 끝나면 정리 작업이 공대를 삭제한다', async () => {
    await as(B)
    const P2 = (await q<{ id: string }>(`select id from public.parties where name = 'P2'`))[0].id
    await q(`select public.request_party_deletion($1, 'P2')`, [P2])
    await admin()
    await q(`update public.parties set deletion_scheduled_at = now() - interval '1 minute' where id = $1`, [P2])
    expect((await q<{ r: { parties: number } }>(`select public.run_retention() as r`))[0].r.parties).toBe(1)
    expect(await q(`select id from public.parties where id = $1`, [P2])).toEqual([])
    expect((await q(`select 1 from public.audit_logs where action = 'party.purged'`))).toHaveLength(1)
  })
})

describe('공대 보관 켜기/끄기', () => {
  it('공대장만 켜고 끌 수 있다', async () => {
    await as(D)
    await expect(q(`select public.unarchive_party($1)`, [P1])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.archive_party($1)`, [P1])
    await as(C)
    expect((await q<{ a: string | null }>(`select archived_at as a from public.parties where id = $1`, [P1]))[0].a).not.toBeNull()
    await as(A)
    await q(`select public.unarchive_party($1)`, [P1])
    expect((await q<{ a: string | null }>(`select archived_at as a from public.parties where id = $1`, [P1]))[0].a).toBeNull()
  })
})

describe('신고 기록 1년 보관', () => {
  it('처리 완료 후 1년이 지나면 삭제되고, 보관 연장이면 남는다', async () => {
    await as(C)
    const r1 = (await q<{ id: string }>(`select public.submit_report('MEMBER'::public.report_target, $1, 'ABUSE'::public.report_reason, null) as id`, [E]))[0].id
    await as(D)
    const r2 = (await q<{ id: string }>(`select public.submit_report('MEMBER'::public.report_target, $1, 'ABUSE'::public.report_reason, null) as id`, [C]))[0].id
    await as(Z)
    await q(`select public.admin_set_report_status($1, 'RESOLVED'::public.report_status, null)`, [r1])
    await q(`select public.admin_set_report_status($1, 'DISMISSED'::public.report_status, null)`, [r2])
    expect((await q<{ r: string | null }>(`select resolved_at as r from public.platform_reports where id = $1`, [r1]))[0].r).not.toBeNull()
    await q(`select public.admin_set_report_hold($1, true)`, [r2])
    await admin()
    await q(`update public.platform_reports set resolved_at = now() - interval '366 days'`)
    const out = (await q<{ r: { reports: number } }>(`select public.run_retention() as r`))[0].r
    expect(out.reports).toBe(1)
    expect((await q<{ id: string }>(`select id from public.platform_reports`)).map((x) => x.id)).toEqual([r2])
  })

  it('처리 전 신고는 오래돼도 지워지지 않고, 일반 사용자는 보관 연장을 바꿀 수 없다', async () => {
    await as(C)
    await q(`select public.submit_report('PARTY'::public.report_target, $1, 'SPAM_AD'::public.report_reason, null)`, [P1])
    await expect(q(`select public.admin_set_report_hold($1, false)`, [P1])).rejects.toThrow()
    await admin()
    await q(`update public.platform_reports set created_at = now() - interval '5 years'`)
    expect((await q<{ r: { reports: number } }>(`select public.run_retention() as r`))[0].r.reports).toBe(0)
  })
})

describe('삭제된 공지 30일 후 완전 삭제', () => {
  it('삭제하면 공대원에게 보이지 않고 30일 뒤 정리된다', async () => {
    await as(A)
    const a = (await q<{ id: string }>(`select public.save_announcement($1, null, '제목', '내용', true) as id`, [P1]))[0].id
    await as(C)
    expect(await q(`select id from public.announcements where id = $1`, [a])).toHaveLength(1)
    await as(A)
    await q(`select public.delete_announcement($1)`, [a])
    await expect(q(`select public.delete_announcement($1)`, [a])).rejects.toThrow(/not found/)
    await expect(q(`select public.save_announcement($1, $2, '수정', '수정', false)`, [P1, a])).rejects.toThrow(/not found/)
    await as(C)
    expect(await q(`select id from public.announcements where id = $1`, [a])).toEqual([])
    await admin()
    expect((await q<{ r: { announcements: number } }>(`select public.run_retention() as r`))[0].r.announcements).toBe(0)
    await q(`update public.announcements set deleted_at = now() - interval '31 days' where id = $1`, [a])
    expect((await q<{ r: { announcements: number } }>(`select public.run_retention() as r`))[0].r.announcements).toBe(1)
  })

  it('정리 작업은 일반 로그인 사용자가 실행할 수 없다', async () => {
    await as(A)
    await expect(q(`select public.run_retention()`)).rejects.toThrow(/permission denied/)
    await as(null)
    await expect(q(`select public.run_retention()`)).rejects.toThrow(/permission denied/)
  })
})

describe('탈퇴한 사용자의 참석 기록 익명화', () => {
  it('계정을 삭제해도 참석 기록이 이름 없이 통계에 남는다', async () => {
    await admin()
    const s = (await q<{ id: string }>(`insert into public.schedules (party_id, title, content_type, start_at, end_at, created_by)
      values ($1, 'old', 'SAVAGE', now() - interval '2 days 3 hours', now() - interval '2 days', $2) returning id`, [P1, A]))[0].id
    await q(`update public.party_members set joined_at = now() - interval '30 days' where party_id = $1`, [P1])
    await q(`insert into public.schedule_attendance (party_id, schedule_id, user_id, status) values ($1, $2, $3, 'AVAILABLE'), ($1, $2, $4, 'UNAVAILABLE')`, [P1, s, E, C])
    await as(A)
    const before = (await q<{ s: { attended: number; expected: number } }>(`select public.party_stats($1, now() - interval '60 days', now() + interval '1 day') as s`, [P1]))[0].s
    await admin()
    await q(`delete from auth.users where id = $1`, [E])
    expect(await q(`select * from public.schedule_attendance where user_id = $1`, [E])).toEqual([])
    const kept = await q<{ status: string }>(`select status from public.attendance_departed`)
    expect(kept).toEqual([{ status: 'AVAILABLE' }])
    await as(A)
    const after = (await q<{ s: { attended: number; expected: number; members: { user_id: string }[] } }>(`select public.party_stats($1, now() - interval '60 days', now() + interval '1 day') as s`, [P1]))[0].s
    expect(after.attended).toBe(before.attended)
    expect(after.expected).toBe(before.expected)
    expect(after.members.some((m) => m.user_id === E)).toBe(false)
    await as(C)
    await expect(q(`select * from public.attendance_departed`)).rejects.toThrow(/permission denied/)
  })
})
