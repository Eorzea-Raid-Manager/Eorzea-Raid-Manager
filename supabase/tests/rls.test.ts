// RLS·권한·RPC 통합 테스트 (Docker 없이 PGlite로 실행: npm test)
// 마이그레이션을 순서대로 적용한 뒤, 사용자 역할로 전환해 실제 접근 결과를 확인합니다.
import { PGlite } from '@electric-sql/pglite'
import { readdirSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'

const MIGRATIONS = new URL('../migrations/', import.meta.url)
const uid = (c: string) => `00000000-0000-4000-8000-0000000000${c}`
const A = uid('0a') // P1 공대장
const B = uid('0b') // P2 공대장
const C = uid('0c')
const D = uid('0d')
const E = uid('0e')

// Supabase가 기본 제공하는 요소를 흉내 냅니다.
const BOOTSTRAP = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb not null default '{}'::jsonb);
  create function auth.uid() returns uuid language sql stable as $$
    select coalesce(
      nullif(current_setting('request.jwt.claim.sub', true), ''),
      (nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub'))::uuid $$;
  grant usage on schema auth, public to anon, authenticated, service_role;
  grant execute on function auth.uid() to anon, authenticated, service_role;
`

let pg: PGlite

async function as(user: string | null, role: 'authenticated' | 'anon' = 'authenticated') {
  await pg.exec('reset role')
  await pg.query(`select set_config('request.jwt.claims', $1, false)`, [
    JSON.stringify(user ? { sub: user, role } : {}),
  ])
  await pg.exec(`set role ${role}`)
}
async function admin() {
  await pg.exec('reset role')
}
async function q<T = Record<string, unknown>>(sql: string, params: unknown[] = []) {
  return (await pg.query<T>(sql, params)).rows
}
const newParty = async (name: string, extra: Record<string, unknown> = {}) => {
  const r = await q<{ create_party: string }>(
    `select public.create_party($1, $2, 'SAVAGE'::public.party_type, $3::smallint) as create_party`,
    [name, (extra.intro as string) ?? null, (extra.max as number) ?? 8],
  )
  return r[0].create_party
}
const invite = async (party: string, hours = 72, maxUses: number | null = null) =>
  (await q<{ token: string; id: string }>(`select * from public.create_invite($1, $2, $3)`, [party, hours, maxUses]))[0]
const join = async (token: string) =>
  (await q<{ request_join: string }>(`select public.request_join($1, 'hi') as request_join`, [token]))[0].request_join
const roleOf = async (party: string, user: string) =>
  (await q<{ role: string }>(`select role from public.party_members where party_id=$1 and user_id=$2`, [party, user]))[0]?.role

let P1 = ''
let P2 = ''
let inviteP1: { token: string; id: string }

beforeAll(async () => {
  pg = new PGlite()
  await pg.exec(BOOTSTRAP)
  const files = readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()
  for (const f of files) {
    if (f.includes('storage')) continue // Supabase Storage 전용
    await pg.exec(readFileSync(new URL(f, MIGRATIONS), 'utf8'))
  }
  for (const [id, nick] of [[A, '은빛서리'], [B, '검은방패'], [C, '모그리사랑'], [D, '카벙클'], [E, '푸른칼날']]) {
    await pg.query(`insert into auth.users (id, email, raw_user_meta_data) values ($1, $2, $3)`, [
      id, `${nick}@example.com`, JSON.stringify({ nickname: nick }),
    ])
  }
})

describe('계정·프로필', () => {
  it('가입하면 프로필이 자동 생성된다', async () => {
    await admin()
    expect(await q(`select count(*)::int as n from public.profiles`)).toEqual([{ n: 5 }])
  })

  it('닉네임이 없으면 이메일 앞부분, 너무 짧으면 임시 이름을 쓴다', async () => {
    await admin()
    await pg.query(`insert into auth.users (id, email) values ($1, 'abcdef@example.com')`, [uid('f1')])
    await pg.query(`insert into auth.users (id, email) values ($1, 'x@example.com')`, [uid('f2')])
    const rows = await q<{ id: string; nickname: string }>(
      `select id, nickname from public.profiles where id in ($1, $2) order by id`, [uid('f1'), uid('f2')])
    expect(rows[0].nickname).toBe('abcdef')
    expect(rows[1].nickname).toMatch(/^user/)
  })

  it('본인 프로필만 수정할 수 있다', async () => {
    await as(A)
    const own = await q(`update public.profiles set intro = '안녕' where id = $1 returning id`, [A])
    expect(own).toHaveLength(1)
    const other = await q(`update public.profiles set intro = '해킹' where id = $1 returning id`, [B])
    expect(other).toHaveLength(0)
  })

  it('프로필 id 같은 보호 컬럼은 수정할 수 없다', async () => {
    await as(A)
    await expect(pg.query(`update public.profiles set id = $1 where id = $2`, [uid('99'), A])).rejects.toThrow(/permission denied/)
  })

  it('공대를 공유하지 않으면 다른 사람 프로필이 보이지 않는다', async () => {
    await as(A)
    const rows = await q<{ id: string }>(`select id from public.profiles`)
    expect(rows.map((r) => r.id)).toEqual([A])
  })
})

describe('공대 생성과 격리', () => {
  it('공대를 만들면 만든 사람이 OWNER이고 기본 권한이 채워진다', async () => {
    await as(A)
    P1 = await newParty('새벽의 검', { max: 3 })
    await as(B)
    P2 = await newParty('달그림자')
    await as(A)
    expect(await roleOf(P1, A)).toBe('OWNER')
    const perms = await q<{ feature_key: string; granted: boolean }>(
      `select feature_key, granted from public.party_permissions where party_id = $1`, [P1])
    expect(perms).toHaveLength(7)
    expect(perms.filter((p) => p.granted).map((p) => p.feature_key).sort()).toEqual(
      ['ATTENDANCE_MANAGE', 'MEMBER_MANAGE', 'ROSTER_EDIT', 'SCHEDULE_EDIT'])
  })

  it('다른 공대의 공대·공대원·권한 정보는 보이지 않는다', async () => {
    await as(A)
    expect((await q<{ id: string }>(`select id from public.parties`)).map((r) => r.id)).toEqual([P1])
    expect(await q(`select 1 from public.party_members where party_id = $1`, [P2])).toHaveLength(0)
    expect(await q(`select 1 from public.party_permissions where party_id = $1`, [P2])).toHaveLength(0)
    await as(B)
    expect((await q<{ id: string }>(`select id from public.parties`)).map((r) => r.id)).toEqual([P2])
  })

  it('다른 공대 설정은 수정할 수 없다', async () => {
    await as(B)
    const rows = await q(`update public.parties set name = '탈취' where id = $1 returning id`, [P1])
    expect(rows).toHaveLength(0)
  })

  it('공대장은 설정을 수정할 수 있다', async () => {
    await as(A)
    const rows = await q(`update public.parties set name = '새벽의 검 II' where id = $1 returning id`, [P1])
    expect(rows).toHaveLength(1)
  })

  it('직접 INSERT·권한 컬럼 수정은 막혀 있다', async () => {
    await as(A)
    await expect(pg.query(`insert into public.parties (name) values ('직접생성')`)).rejects.toThrow(/permission denied/)
    await expect(pg.query(`insert into public.party_members (party_id, user_id, role) values ($1, $2, 'OWNER')`, [P1, C])).rejects.toThrow(/permission denied/)
    await expect(pg.query(`update public.party_members set role = 'OWNER' where party_id = $1`, [P1])).rejects.toThrow(/permission denied/)
    await expect(pg.query(`insert into public.audit_logs (action) values ('forged')`)).rejects.toThrow(/permission denied/)
    await expect(pg.query(`select * from public.platform_admins`)).rejects.toThrow(/permission denied/)
  })

  it('존재하지 않는 직업·시간대 코드는 거부된다', async () => {
    await as(A)
    await expect(pg.query(`update public.parties set recruiting_jobs = '{XXX}' where id = $1`, [P1])).rejects.toThrow(/invalid job code/)
    await expect(pg.query(`update public.parties set active_slots = '{NOPE}' where id = $1`, [P1])).rejects.toThrow(/invalid slot code/)
    const ok = await q(`update public.parties set recruiting_jobs = '{PLD,WHM}', active_slots = '{WEEKDAY_EVENING}' where id = $1 returning id`, [P1])
    expect(ok).toHaveLength(1)
  })

  it('한 사용자가 만들 수 있는 공대는 10개까지다', async () => {
    await as(E)
    for (let i = 0; i < 10; i++) await newParty(`E공대${i}`)
    await expect(newParty('E공대초과')).rejects.toThrow(/limit/)
  })

  it('로그인하지 않은(anon) 요청은 전부 거부된다', async () => {
    await as(null, 'anon')
    await expect(pg.query(`select * from public.parties`)).rejects.toThrow(/permission denied/)
    await expect(pg.query(`select public.create_party('익명공대')`)).rejects.toThrow(/permission denied/)
  })
})

describe('초대와 가입', () => {
  it('공대원이 아니면 초대 목록을 못 보고 초대를 만들 수 없다', async () => {
    await as(C)
    expect(await q(`select 1 from public.party_invites`)).toHaveLength(0)
    await expect(invite(P1)).rejects.toThrow(/forbidden/)
  })

  it('공대장은 초대를 만들 수 있고 만료·횟수 범위가 검증된다', async () => {
    await as(A)
    inviteP1 = await invite(P1)
    expect(inviteP1.token).toMatch(/^[0-9a-f]{32}$/)
    await expect(invite(P1, 0)).rejects.toThrow(/expires_hours/)
    await expect(invite(P1, 721)).rejects.toThrow(/expires_hours/)
    await expect(invite(P1, 72, 0)).rejects.toThrow(/max_uses/)
  })

  it('초대 미리보기는 상태 사유를 알려주고 디스코드 정보는 노출하지 않는다', async () => {
    await as(C)
    const ok = await q<Record<string, unknown>>(`select * from public.preview_invite($1)`, [inviteP1.token])
    expect(ok[0]).toMatchObject({ valid: true, reason: null, member_count: 1, max_members: 3 })
    expect(Object.keys(ok[0])).not.toContain('discord_invite_url')
    const nf = await q<Record<string, unknown>>(`select * from public.preview_invite('nope')`)
    expect(nf[0]).toMatchObject({ valid: false, reason: 'NOT_FOUND' })
  })

  it('폐기·만료·횟수 소진된 초대로는 신청할 수 없다', async () => {
    await as(A)
    const revoked = await invite(P1)
    await q(`select public.revoke_invite($1)`, [revoked.id])
    const expired = await invite(P1)
    const once = await invite(P1, 72, 1)
    await admin()
    await pg.query(`update public.party_invites set expires_at = now() - interval '1 hour' where id = $1`, [expired.id])
    await as(D)
    await expect(join(revoked.token)).rejects.toThrow(/revoked/)
    await expect(join(expired.token)).rejects.toThrow(/expired/)
    await as(E)
    await join(once.token)
    await as(D)
    await expect(join(once.token)).rejects.toThrow(/used up/)
    // E의 신청은 이후 정원 테스트에서 사용하므로 취소해 둔다.
    await as(E)
    const req = await q<{ id: string }>(`select id from public.party_join_requests where user_id = $1`, [E])
    await q(`select public.cancel_join_request($1)`, [req[0].id])
  })

  it('가입 신청: 중복 신청은 막히고, 심사자만 신청자 프로필을 본다', async () => {
    await as(C)
    const reqC = await join(inviteP1.token)
    await expect(join(inviteP1.token)).rejects.toThrow(/duplicate key|unique/)
    await as(A)
    expect((await q(`select id from public.profiles where id = $1`, [C]))).toHaveLength(1)
    await as(D)
    expect((await q(`select id from public.profiles where id = $1`, [C]))).toHaveLength(0)
    await as(C)
    await expect(q(`select public.decide_join_request($1, true)`, [reqC])).rejects.toThrow(/forbidden/)
  })

  it('공대장이 승인하면 공대원이 되고 공대 정보를 볼 수 있다', async () => {
    await as(A)
    const [req] = await q<{ id: string }>(`select id from public.party_join_requests where user_id = $1 and status = 'PENDING'`, [C])
    await q(`select public.decide_join_request($1, true)`, [req.id])
    await expect(q(`select public.decide_join_request($1, true)`, [req.id])).rejects.toThrow(/already decided/)
    await as(C)
    expect(await roleOf(P1, C)).toBe('MEMBER')
    expect((await q(`select id from public.parties`)).length).toBe(1)
    expect((await q(`select 1 from public.party_members where party_id = $1`, [P1])).length).toBe(2)
    expect(await q(`select 1 from public.party_invites`)).toHaveLength(0) // 일반 공대원은 초대 목록 못 봄
    await expect(invite(P1)).rejects.toThrow(/forbidden/)
  })

  it('정원이 차면 승인이 막힌다', async () => {
    await as(D)
    await join(inviteP1.token)
    await as(E)
    await join(inviteP1.token)
    await as(A)
    const pending = await q<{ id: string; user_id: string }>(
      `select id, user_id from public.party_join_requests where party_id = $1 and status = 'PENDING' order by created_at`, [P1])
    expect(pending).toHaveLength(2)
    await q(`select public.decide_join_request($1, true)`, [pending[0].id]) // D 승인 → 3/3
    await expect(q(`select public.decide_join_request($1, true)`, [pending[1].id])).rejects.toThrow(/full/)
    await q(`select public.decide_join_request($1, false)`, [pending[1].id]) // E 거절
    const st = await q<{ status: string }>(`select status from public.party_join_requests where id = $1`, [pending[1].id])
    expect(st[0].status).toBe('REJECTED')
  })
})

describe('역할과 허용 기능', () => {
  it('SUB_LEADER는 기본 허용 기능(공대원 관리)을 쓸 수 있다', async () => {
    await as(A)
    await q(`select public.set_member_role($1, $2, 'SUB_LEADER')`, [P1, C])
    await as(C)
    expect(await roleOf(P1, C)).toBe('SUB_LEADER')
    const inv = await invite(P1, 24)
    expect(inv.token).toBeTruthy()
    expect(await q(`select 1 from public.party_invites`)).not.toHaveLength(0)
  })

  it('SUB_LEADER는 역할·권한 변경, 위임, 보관을 할 수 없다', async () => {
    await as(C)
    await expect(q(`select public.set_member_role($1, $2, 'MEMBER')`, [P1, D])).rejects.toThrow(/forbidden/)
    await expect(q(`select public.set_sub_leader_permissions($1, '{"ANNOUNCE": true}')`, [P1])).rejects.toThrow(/forbidden/)
    await expect(q(`select public.transfer_ownership($1, $2)`, [P1, C])).rejects.toThrow(/forbidden/)
    await expect(q(`select public.archive_party($1)`, [P1])).rejects.toThrow(/forbidden/)
    expect(await q(`update public.parties set name = 'x' where id = $1 returning id`, [P1])).toHaveLength(0)
  })

  it('공대장이 허용을 끄면 SUB_LEADER의 해당 기능이 즉시 막힌다', async () => {
    await as(A)
    await q(`select public.set_sub_leader_permissions($1, '{"MEMBER_MANAGE": false}')`, [P1])
    await as(C)
    await expect(invite(P1)).rejects.toThrow(/forbidden/)
    expect(await q(`select 1 from public.party_invites`)).toHaveLength(0)
    await as(A)
    await q(`select public.set_sub_leader_permissions($1, '{"MEMBER_MANAGE": true}')`, [P1])
  })

  it('알 수 없는 권한 키나 잘못된 값은 거부된다', async () => {
    await as(A)
    await expect(q(`select public.set_sub_leader_permissions($1, '{"HACK": true}')`, [P1])).rejects.toThrow(/unknown permission/)
    await expect(q(`select public.set_sub_leader_permissions($1, '{"ANNOUNCE": "yes"}')`, [P1])).rejects.toThrow(/boolean/)
  })

  it('추방 규칙: SUB_LEADER는 일반 공대원만, 공대장은 추방 불가', async () => {
    await as(C)
    await expect(q(`select public.remove_member($1, $2)`, [P1, A])).rejects.toThrow(/cannot remove owner/)
    await q(`select public.remove_member($1, $2)`, [P1, D])
    expect(await roleOf(P1, D)).toBeUndefined()
  })

  it('직업 정보는 본인 행만 수정할 수 있고 역할은 직접 못 바꾼다', async () => {
    await as(C)
    expect(await q(`update public.party_members set main_job = 'WHM' where party_id = $1 and user_id = $2 returning id`, [P1, C])).toHaveLength(1)
    expect(await q(`update public.party_members set main_job = 'PLD' where party_id = $1 and user_id = $2 returning id`, [P1, A])).toHaveLength(0)
    await expect(pg.query(`update public.party_members set role = 'OWNER' where user_id = $1`, [C])).rejects.toThrow(/permission denied/)
    await expect(pg.query(`update public.party_members set main_job = 'XXX' where user_id = $1`, [C])).rejects.toThrow(/foreign key/)
  })
})

describe('위임·탈퇴·보관', () => {
  it('공대 밖 사람에게는 위임할 수 없다', async () => {
    await as(A)
    await expect(q(`select public.transfer_ownership($1, $2)`, [P1, B])).rejects.toThrow(/must be a member/)
  })

  it('위임하면 공대장은 항상 1명이고 기존 공대장은 SUB_LEADER가 된다', async () => {
    await as(A)
    await q(`select public.transfer_ownership($1, $2)`, [P1, C])
    expect(await roleOf(P1, C)).toBe('OWNER')
    expect(await roleOf(P1, A)).toBe('SUB_LEADER')
    const owners = await q<{ n: number }>(`select count(*)::int as n from public.party_members where party_id = $1 and role = 'OWNER'`, [P1])
    expect(owners[0].n).toBe(1)
    await expect(q(`select public.transfer_ownership($1, $2)`, [P1, C])).rejects.toThrow(/forbidden/)
    expect(await q(`update public.parties set name = '전 공대장' where id = $1 returning id`, [P1])).toHaveLength(0)
    await as(C)
    expect(await q(`update public.parties set name = '새 공대장' where id = $1 returning id`, [P1])).toHaveLength(1)
  })

  it('공대장은 탈퇴할 수 없고, 공대장 행은 직접 삭제도 안 된다', async () => {
    await as(C)
    await expect(q(`select public.leave_party($1)`, [P1])).rejects.toThrow(/transfer ownership/)
    await admin()
    await expect(pg.query(`delete from public.party_members where party_id = $1 and role = 'OWNER'`, [P1])).rejects.toThrow(/owner cannot be removed/)
  })

  it('일반 구성원은 탈퇴할 수 있다', async () => {
    await as(A)
    await q(`select public.leave_party($1)`, [P1])
    expect(await roleOf(P1, A)).toBeUndefined()
    expect(await q(`select 1 from public.parties where id = $1`, [P1])).toHaveLength(0)
  })

  it('보관된 공대는 수정·초대·가입이 막힌다', async () => {
    await as(C)
    const inv = await invite(P1)
    await q(`select public.archive_party($1)`, [P1])
    expect(await q(`update public.parties set name = '보관후' where id = $1 returning id`, [P1])).toHaveLength(0)
    await expect(invite(P1)).rejects.toThrow(/archived/)
    await as(B)
    await expect(join(inv.token)).rejects.toThrow(/archived/)
    const pv = await q<{ valid: boolean; reason: string }>(`select valid, reason from public.preview_invite($1)`, [inv.token])
    expect(pv[0]).toEqual({ valid: false, reason: 'ARCHIVED' })
  })
})

describe('감사 로그', () => {
  it('공대장만 조회할 수 있고 주요 동작이 기록되어 있다', async () => {
    await as(C)
    const actions = (await q<{ action: string }>(`select action from public.audit_logs where party_id = $1`, [P1])).map((r) => r.action)
    for (const a of ['party.create', 'invite.create', 'join.request', 'join.approve', 'member.role', 'permissions.update', 'member.remove', 'party.transfer', 'member.leave', 'party.archive']) {
      expect(actions).toContain(a)
    }
    await as(B)
    expect(await q(`select 1 from public.audit_logs where party_id = $1`, [P1])).toHaveLength(0)
  })

  it('공대를 삭제하면 공대원 행이 함께 정리된다', async () => {
    await admin()
    await pg.query(`delete from public.parties where id = $1`, [P1])
    expect(await q(`select 1 from public.party_members where party_id = $1`, [P1])).toHaveLength(0)
  })
})
