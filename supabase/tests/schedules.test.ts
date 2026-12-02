// Phase 2 통합 테스트: 일정·반복·참석·로스터·템플릿 (PGlite, Docker 불필요)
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

// 2030-01-07은 월요일. 20:00~23:00 KST
const START = '2030-01-07T11:00:00Z'
const END = '2030-01-07T14:00:00Z'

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

async function newSchedule(party = P1, who = A, title = '영식 3층 트라이') {
  await as(who)
  return (await q<{ id: string }>(
    `select public.create_schedule($1, $2, 'SAVAGE'::public.party_type, $3, $4) as id`,
    [party, title, START, END],
  ))[0].id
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

describe('일정 권한', () => {
  it('공대원은 일정을 만들 수 없다', async () => {
    await as(C)
    await expect(q(`select public.create_schedule($1, 'x', 'SAVAGE'::public.party_type, $2, $3)`, [P1, START, END]))
      .rejects.toThrow(/forbidden/)
  })

  it('부공대장은 기본 허용 기능으로 일정을 만들 수 있고, 권한을 끄면 막힌다', async () => {
    const id = await newSchedule(P1, D, '부공대장 일정')
    expect(id).toBeTruthy()
    await as(A)
    await q(`select public.set_sub_leader_permissions($1, '{"SCHEDULE_EDIT": false}'::jsonb)`, [P1])
    await as(D)
    await expect(q(`select public.create_schedule($1, 'y', 'SAVAGE'::public.party_type, $2, $3)`, [P1, START, END]))
      .rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.set_sub_leader_permissions($1, '{"SCHEDULE_EDIT": true}'::jsonb)`, [P1])
  })

  it('다른 공대 일정은 보이지도, 만들 수도 없다', async () => {
    const id = await newSchedule(P1, A, '비공개 일정')
    await as(B)
    expect(await q(`select id from public.schedules where id = $1`, [id])).toHaveLength(0)
    await expect(q(`select public.create_schedule($1, 'z', 'SAVAGE'::public.party_type, $2, $3)`, [P1, START, END]))
      .rejects.toThrow(/forbidden/)
    await expect(q(`select public.update_schedule($1, 'z', 'SAVAGE'::public.party_type, $2, $3)`, [id, START, END]))
      .rejects.toThrow(/forbidden/)
  })

  it('테이블에 직접 쓸 수 없다', async () => {
    await as(A)
    await expect(pg.query(`insert into public.schedules (party_id, title, start_at, end_at) values ($1, 'x', $2, $3)`, [P1, START, END]))
      .rejects.toThrow(/permission denied/)
    const id = await newSchedule()
    await expect(pg.query(`update public.schedules set title = 'h' where id = $1`, [id])).rejects.toThrow(/permission denied/)
    await expect(pg.query(`delete from public.schedules where id = $1`, [id])).rejects.toThrow(/permission denied/)
  })

  it('private 함수는 직접 호출할 수 없다', async () => {
    await as(A)
    await expect(pg.query(`select private.generate_occurrences(gen_random_uuid(), '2030-01-01', '2030-02-01')`))
      .rejects.toThrow(/permission denied/)
  })
})

describe('일정 등록·수정·삭제', () => {
  it('시간이 잘못되면 거부한다', async () => {
    await as(A)
    await expect(q(`select public.create_schedule($1, 'x', 'SAVAGE'::public.party_type, $2, $3)`, [P1, END, START]))
      .rejects.toThrow(/invalid time/)
    await expect(q(`select public.create_schedule($1, 'x', 'SAVAGE'::public.party_type, $2, $3)`, [P1, START, '2030-01-09T11:00:00Z']))
      .rejects.toThrow(/invalid time/)
  })

  it('수정하면 변경 이력이 남는다', async () => {
    const id = await newSchedule(P1, A, '수정 전')
    await q(`select public.update_schedule($1, '수정 후', 'SAVAGE'::public.party_type, $2, $3)`, [id, START, END])
    await as(C) // 공대원도 이력은 볼 수 있다
    const h = await q<{ action: string }>(`select action from public.schedule_history where schedule_id = $1 order by created_at, action`, [id])
    expect(h.map((x) => x.action)).toEqual(expect.arrayContaining(['create', 'update']))
  })

  it('취소와 취소 해제', async () => {
    const id = await newSchedule()
    await q(`select public.set_schedule_cancelled($1, true, '인원 부족')`, [id])
    expect((await q<{ is_cancelled: boolean }>(`select is_cancelled from public.schedules where id = $1`, [id]))[0].is_cancelled).toBe(true)
    await q(`select public.set_schedule_cancelled($1, false)`, [id])
    expect((await q<{ is_cancelled: boolean; cancel_reason: string | null }>(`select is_cancelled, cancel_reason from public.schedules where id = $1`, [id]))[0])
      .toEqual({ is_cancelled: false, cancel_reason: null })
  })

  it('삭제는 감사 로그에 남는다', async () => {
    const id = await newSchedule(P1, A, '삭제할 일정')
    await q(`select public.delete_schedule($1)`, [id])
    expect(await q(`select id from public.schedules where id = $1`, [id])).toHaveLength(0)
    const log = await q(`select action from public.audit_logs where target_id = $1`, [id])
    expect(log).toEqual([{ action: 'schedule.delete' }])
  })

  it('일정 복사는 시간만 옮기고 내용을 유지한다', async () => {
    const id = await newSchedule(P1, A, '복사 원본')
    const copy = (await q<{ id: string }>(`select public.copy_schedule($1, '2030-02-04T11:00:00Z') as id`, [id]))[0].id
    const row = (await q<{ title: string; end_at: string }>(`select title, end_at from public.schedules where id = $1`, [copy]))[0]
    expect(row.title).toBe('복사 원본')
    expect(new Date(row.end_at).toISOString()).toBe('2030-02-04T14:00:00.000Z')
  })
})

describe('반복 일정', () => {
  let recId = ''
  let first = ''

  it('매주 월요일 반복은 12주 치가 만들어진다', async () => {
    await as(A)
    first = (await q<{ id: string }>(
      `select public.create_schedule($1, '주간 트라이', 'SAVAGE'::public.party_type, $2, $3, null, null, null, null,
         'WEEKLY'::public.recurrence_rule) as id`, [P1, START, END]))[0].id
    recId = (await q<{ recurrence_id: string }>(`select recurrence_id from public.schedules where id = $1`, [first]))[0].recurrence_id
    const rows = await q<{ start_at: string }>(`select start_at from public.schedules where recurrence_id = $1 order by start_at`, [recId])
    expect(rows).toHaveLength(12)
    for (const r of rows) expect(new Date(r.start_at).getUTCHours()).toBe(11) // 20:00 KST
  })

  it('격주 반복은 2주 간격', async () => {
    await as(A)
    const id = (await q<{ id: string }>(
      `select public.create_schedule($1, '격주', 'SAVAGE'::public.party_type, $2, $3, null, null, null, null,
         'BIWEEKLY'::public.recurrence_rule, array[1]::smallint[]) as id`, [P1, START, END]))[0].id
    const rec = (await q<{ recurrence_id: string }>(`select recurrence_id from public.schedules where id = $1`, [id]))[0].recurrence_id
    const rows = await q<{ start_at: string }>(`select start_at from public.schedules where recurrence_id = $1 order by start_at`, [rec])
    expect(rows).toHaveLength(6)
    const gap = (new Date(rows[1].start_at).getTime() - new Date(rows[0].start_at).getTime()) / 86400000
    expect(gap).toBe(14)
  })

  it('요일 여러 개 + 종료일', async () => {
    await as(A)
    const id = (await q<{ id: string }>(
      `select public.create_schedule($1, '월·수', 'SAVAGE'::public.party_type, $2, $3, null, null, null, null,
         'WEEKLY'::public.recurrence_rule, array[1,3]::smallint[], '2030-01-20'::date) as id`, [P1, START, END]))[0].id
    const rec = (await q<{ recurrence_id: string }>(`select recurrence_id from public.schedules where id = $1`, [id]))[0].recurrence_id
    expect(await q(`select 1 from public.schedules where recurrence_id = $1`, [rec])).toHaveLength(4) // 1/7, 1/9, 1/14, 1/16
  })

  it('한 회차만 수정하면 나머지는 그대로', async () => {
    await as(A)
    const rows = await q<{ id: string }>(`select id from public.schedules where recurrence_id = $1 order by start_at`, [recId])
    await q(`select public.update_schedule($1, '이번 주만 변경', 'SAVAGE'::public.party_type, '2030-01-14T12:00:00Z', '2030-01-14T15:00:00Z')`, [rows[1].id])
    const after = await q<{ title: string; start_at: string }>(`select title, start_at from public.schedules where recurrence_id = $1 order by original_start_at`, [recId])
    expect(after[1].title).toBe('이번 주만 변경')
    expect(after.filter((r) => r.title === '주간 트라이')).toHaveLength(11)
    expect(new Date(after[2].start_at).getUTCHours()).toBe(11)
  })

  it('이후 전체 수정은 시각·내용만 바꾸고 날짜는 유지한다', async () => {
    await as(A)
    const rows = await q<{ id: string }>(`select id from public.schedules where recurrence_id = $1 order by original_start_at`, [recId])
    await q(`select public.update_schedule($1, '새 제목', 'SAVAGE'::public.party_type, '2030-01-28T12:00:00Z', '2030-01-28T15:00:00Z', null, null, null, null, 'FOLLOWING')`, [rows[3].id])
    const after = await q<{ title: string; start_at: string; end_at: string }>(
      `select title, start_at, end_at from public.schedules where recurrence_id = $1 order by original_start_at`, [recId])
    expect(after[2].title).toBe('주간 트라이') // 이전 회차는 그대로
    for (const r of after.slice(4)) {
      expect(r.title).toBe('새 제목')
      expect(new Date(r.start_at).getUTCHours()).toBe(12) // 21:00 KST
      expect(new Date(r.start_at).getUTCDay()).toBe(1) // 요일 유지(월)
    }
  })

  it('이후 전체 삭제는 반복을 끝내고, 더 만들어도 되살아나지 않는다', async () => {
    await as(A)
    const rows = await q<{ id: string }>(`select id from public.schedules where recurrence_id = $1 order by original_start_at`, [recId])
    await q(`select public.delete_schedule($1, 'FOLLOWING')`, [rows[6].id])
    expect(await q(`select 1 from public.schedules where recurrence_id = $1`, [recId])).toHaveLength(6)
    expect(await q<{ n: number }>(`select public.extend_recurrence($1) as n`, [recId])).toEqual([{ n: 0 }])
    expect(await q(`select 1 from public.schedules where recurrence_id = $1`, [recId])).toHaveLength(6)
  })

  it('종료일이 없는 반복은 12주씩 더 만들 수 있다', async () => {
    await as(A)
    const id = (await q<{ id: string }>(
      `select public.create_schedule($1, '연장 테스트', 'SAVAGE'::public.party_type, $2, $3, null, null, null, null,
         'WEEKLY'::public.recurrence_rule) as id`, [P1, START, END]))[0].id
    const rec = (await q<{ recurrence_id: string }>(`select recurrence_id from public.schedules where id = $1`, [id]))[0].recurrence_id
    expect((await q<{ n: number }>(`select public.extend_recurrence($1) as n`, [rec]))[0].n).toBe(12)
    expect(await q(`select 1 from public.schedules where recurrence_id = $1`, [rec])).toHaveLength(24)
    await as(C)
    await expect(q(`select public.extend_recurrence($1)`, [rec])).rejects.toThrow(/forbidden/)
  })
})

describe('참석', () => {
  let s = ''
  beforeAll(async () => {
    s = await newSchedule(P1, A, '참석 테스트')
  })

  it('응답하면 저장되고 상태가 바뀔 때만 이력이 남는다', async () => {
    await as(C)
    await q(`select public.respond_attendance($1, 'AVAILABLE')`, [s])
    await q(`select public.respond_attendance($1, 'AVAILABLE', null, null, '메모만 변경')`, [s])
    await q(`select public.respond_attendance($1, 'UNAVAILABLE', null, null, '야근')`, [s])
    const h = await q<{ from_status: string; to_status: string }>(
      `select from_status, to_status from public.schedule_attendance_history where schedule_id = $1 and user_id = $2 order by changed_at, to_status`, [s, C])
    expect(h).toHaveLength(2)
    expect(h[0]).toEqual({ from_status: 'PENDING', to_status: 'AVAILABLE' })
    expect(h[1]).toEqual({ from_status: 'AVAILABLE', to_status: 'UNAVAILABLE' })
  })

  it('부분 참석은 시각을 저장하고, 다른 상태에서는 지운다', async () => {
    await as(E)
    await q(`select public.respond_attendance($1, 'PARTIAL', '2030-01-07T12:00:00Z', '2030-01-07T13:00:00Z')`, [s])
    expect((await q<{ expected_arrival_at: string | null }>(`select expected_arrival_at from public.schedule_attendance where schedule_id = $1 and user_id = $2`, [s, E]))[0].expected_arrival_at).not.toBeNull()
    await q(`select public.respond_attendance($1, 'AVAILABLE', '2030-01-07T12:00:00Z', null)`, [s])
    expect((await q<{ expected_arrival_at: string | null }>(`select expected_arrival_at from public.schedule_attendance where schedule_id = $1 and user_id = $2`, [s, E]))[0].expected_arrival_at).toBeNull()
    await expect(q(`select public.respond_attendance($1, 'PARTIAL', '2030-01-07T13:00:00Z', '2030-01-07T12:00:00Z')`, [s])).rejects.toThrow(/invalid partial/)
  })

  it('본인 응답에는 미응답(PENDING)을 쓸 수 없다', async () => {
    await as(C)
    await expect(q(`select public.respond_attendance($1, 'PENDING')`, [s])).rejects.toThrow(/invalid status/)
  })

  it('다른 공대 사람은 응답할 수 없다', async () => {
    await as(B)
    await expect(q(`select public.respond_attendance($1, 'AVAILABLE')`, [s])).rejects.toThrow(/not found/)
  })

  it('마감 후에는 본인 응답이 막히고, 관리자는 대신 지정할 수 있다', async () => {
    await as(A)
    await q(`select public.close_attendance($1, true)`, [s])
    await as(C)
    await expect(q(`select public.respond_attendance($1, 'AVAILABLE')`, [s])).rejects.toThrow(/closed/)
    await expect(q(`select public.set_member_attendance($1, $2, 'AVAILABLE')`, [s, C])).rejects.toThrow(/forbidden/)
    await as(A)
    await q(`select public.set_member_attendance($1, $2, 'AVAILABLE')`, [s, C])
    const h = await q<{ changed_by: string }>(`select changed_by from public.schedule_attendance_history where schedule_id = $1 and user_id = $2 order by changed_at desc limit 1`, [s, C])
    expect(h[0].changed_by).toBe(A)
    await q(`select public.close_attendance($1, false)`, [s])
    await as(C)
    await q(`select public.respond_attendance($1, 'UNAVAILABLE')`, [s])
  })

  it('취소된 일정에는 응답할 수 없다', async () => {
    const c = await newSchedule(P1, A, '취소됨')
    await q(`select public.set_schedule_cancelled($1, true)`, [c])
    await as(C)
    await expect(q(`select public.respond_attendance($1, 'AVAILABLE')`, [c])).rejects.toThrow(/cancelled/)
  })

  it('직접 쓰기는 막혀 있다', async () => {
    await as(C)
    await expect(pg.query(`update public.schedule_attendance set status = 'AVAILABLE' where schedule_id = $1`, [s])).rejects.toThrow(/permission denied/)
    await expect(pg.query(`insert into public.schedule_attendance (schedule_id, user_id, party_id, status) values ($1, $2, $3, 'AVAILABLE')`, [s, E, P1])).rejects.toThrow(/permission denied/)
  })
})

describe('로스터·템플릿', () => {
  let s1 = ''
  let s2 = ''
  const items = (m: Record<string, string | null>) =>
    JSON.stringify(Object.entries(m).map(([position_code, member_user_id]) => ({ position_code, member_user_id, job_code: position_code === 'MT' ? 'PLD' : null })))

  beforeAll(async () => {
    s1 = await newSchedule(P1, A, '로스터 일정 1')
    s2 = await newSchedule(P1, A, '로스터 일정 2')
  })

  it('저장 후 다시 읽으면 그대로', async () => {
    await as(A)
    await q(`select public.save_roster($1, $2::jsonb)`, [s1, items({ MT: C, H1: E, D1: D })])
    await as(C)
    const r = await q<{ position_code: string; member_user_id: string }>(`select position_code, member_user_id from public.roster_assignments where schedule_id = $1 order by position_code`, [s1])
    expect(r).toEqual([
      { position_code: 'D1', member_user_id: D },
      { position_code: 'H1', member_user_id: E },
      { position_code: 'MT', member_user_id: C },
    ])
  })

  it('한 사람을 두 자리에 넣을 수 없다', async () => {
    await as(A)
    await expect(q(`select public.save_roster($1, $2::jsonb)`, [s1, items({ MT: C, ST: C })])).rejects.toThrow(/duplicate member/)
    // 실패하면 기존 로스터가 유지된다
    expect(await q(`select 1 from public.roster_assignments where schedule_id = $1`, [s1])).toHaveLength(3)
  })

  it('공대원이 아닌 사람, 없는 직업·자리는 거부', async () => {
    await as(A)
    await expect(q(`select public.save_roster($1, $2::jsonb)`, [s1, items({ MT: B })])).rejects.toThrow(/not a member/)
    await expect(q(`select public.save_roster($1, $2::jsonb)`, [s1, JSON.stringify([{ position_code: 'XX' }])])).rejects.toThrow(/invalid position/)
    await expect(q(`select public.save_roster($1, $2::jsonb)`, [s1, JSON.stringify([{ position_code: 'MT', job_code: 'NOPE' }])])).rejects.toThrow(/invalid job/)
  })

  it('외부 대타는 이름으로 기록한다', async () => {
    await as(A)
    await q(`select public.save_roster($1, $2::jsonb)`, [s2, JSON.stringify([{ position_code: 'D4', substitute_name: '지나가던 용사', job_code: 'BLM' }])])
    const r = await q<{ is_substitute: boolean; member_user_id: string | null; substitute_name: string }>(`select is_substitute, member_user_id, substitute_name from public.roster_assignments where schedule_id = $1`, [s2])
    expect(r).toEqual([{ is_substitute: true, member_user_id: null, substitute_name: '지나가던 용사' }])
  })

  it('공대원은 로스터를 바꿀 수 없다', async () => {
    await as(C)
    await expect(q(`select public.save_roster($1, '[]'::jsonb)`, [s1])).rejects.toThrow(/forbidden/)
    await expect(pg.query(`delete from public.roster_assignments where schedule_id = $1`, [s1])).rejects.toThrow(/permission denied/)
  })

  it('지난주 로스터 복사', async () => {
    await as(A)
    await q(`select public.save_roster($1, $2::jsonb)`, [s1, items({ MT: C, H1: E, D1: D })])
    await q(`select public.copy_roster($1, $2)`, [s1, s2])
    expect(await q(`select 1 from public.roster_assignments where schedule_id = $1`, [s2])).toHaveLength(3)
  })

  it('템플릿 저장 → 새 일정에 적용', async () => {
    await as(A)
    const t = (await q<{ id: string }>(`select public.save_template($1, '기본 편성', $2) as id`, [P1, s1]))[0].id
    const s3 = await newSchedule(P1, A, '템플릿 적용')
    await q(`select public.apply_template($1, $2)`, [t, s3])
    const a = await q(`select position_code, member_user_id, job_code from public.roster_assignments where schedule_id = $1 order by position_code`, [s3])
    const b = await q(`select position_code, member_user_id, job_code from public.roster_assignments where schedule_id = $1 order by position_code`, [s1])
    expect(a).toEqual(b)
    await expect(q(`select public.save_template($1, '기본 편성', $2)`, [P1, s1])).rejects.toThrow(/duplicate|unique/)
  })

  it('템플릿은 다른 공대에서 보이지도 쓸 수도 없다', async () => {
    await as(A)
    const t = (await q<{ id: string }>(`select id from public.party_templates where party_id = $1 limit 1`, [P1]))[0].id
    await as(B)
    expect(await q(`select 1 from public.party_templates where id = $1`, [t])).toHaveLength(0)
    const s = await newSchedule(P2, B, 'P2 일정')
    await expect(q(`select public.apply_template($1, $2)`, [t, s])).rejects.toThrow(/not found/)
  })

  it('탈퇴한 공대원은 템플릿 적용 시 자리에서 빠진다', async () => {
    await as(A)
    const t = (await q<{ id: string }>(`select id from public.party_templates where party_id = $1 limit 1`, [P1]))[0].id
    await as(E)
    await q(`select public.leave_party($1)`, [P1])
    await as(A)
    const s4 = await newSchedule(P1, A, '탈퇴 후 적용')
    await q(`select public.apply_template($1, $2)`, [t, s4])
    const rows = await q<{ position_code: string; member_user_id: string | null }>(`select position_code, member_user_id from public.roster_assignments where schedule_id = $1 and position_code = 'H1'`, [s4])
    expect(rows.every((r) => r.member_user_id === null)).toBe(true)
  })

  it('일정 복사 시 로스터를 함께 복사할 수 있다', async () => {
    await as(A)
    const copy = (await q<{ id: string }>(`select public.copy_schedule($1, '2030-03-04T11:00:00Z', true) as id`, [s1]))[0].id
    expect((await q(`select 1 from public.roster_assignments where schedule_id = $1`, [copy])).length).toBeGreaterThan(0)
  })
})

describe('익명 접근', () => {
  it('로그인하지 않으면 아무것도 못 한다', async () => {
    await as(null)
    await expect(pg.query(`select * from public.schedules`)).rejects.toThrow(/permission denied/)
    await expect(pg.query(`select public.create_schedule($1, 'x', 'SAVAGE'::public.party_type, $2, $3)`, [P1, START, END])).rejects.toThrow(/permission denied/)
    await admin()
  })
})
