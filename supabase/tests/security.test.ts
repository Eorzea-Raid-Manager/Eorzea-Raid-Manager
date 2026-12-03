// Phase 4-A 보안 점검: 모든 테이블·함수에 대한 일괄 검증과 감사 로그 조회 (PGlite, Docker 불필요)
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





// 클라이언트(authenticated)가 직접 고칠 수 있는 컬럼. 여기에 없는 쓰기 권한이 생기면 테스트가 실패합니다.
// 테이블 전체에 대한 INSERT·UPDATE·DELETE는 하나도 허용하지 않습니다. (모든 쓰기는 RPC)
const ALLOWED_COLUMN_UPDATES: Record<string, string[]> = {
  parties: ['discord_invite_url', 'intro', 'is_public', 'max_members', 'name', 'recruit_status', 'recruiting_jobs',
    'active_slots', 'regular_schedule_note', 'type'].sort(),
  profiles: ['avatar_path', 'character_name', 'data_center', 'home_world', 'intro', 'main_job', 'nickname'].sort(),
  party_members: ['main_job', 'sub_job'].sort(),
}

describe('스키마 일괄 점검', () => {
  it('public의 모든 테이블에서 RLS가 켜져 있다', async () => {
    await admin()
    const rows = await q<{ relname: string }>(`select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity`)
    expect(rows.map((r) => r.relname)).toEqual([])
  })

  it('비로그인(anon)은 어떤 테이블에도 권한이 없다', async () => {
    await admin()
    const rows = await q<{ table_name: string; privilege_type: string }>(`select table_name, privilege_type from information_schema.role_table_grants
      where grantee = 'anon' and table_schema = 'public'`)
    expect(rows).toEqual([])
  })

  it('비로그인이 실행할 수 있는 public 함수는 이메일 중복 확인, 공유 로스터·캘린더 구독·초대 미리보기·공지사항 조회뿐이다', async () => {
    await admin()
    const rows = await q<{ proname: string }>(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')`)
    expect(rows.map((r) => r.proname).sort()).toEqual([
      'email_available', 'get_calendar_feed', 'get_shared_roster', 'get_site_notice', 'invite_og', 'list_site_notices',
    ])
  })

  it('로그인 사용자는 어떤 테이블에도 테이블 단위 쓰기 권한이 없다', async () => {
    await admin()
    const rows = await q<{ table_name: string; privilege_type: string }>(`select table_name, privilege_type from information_schema.role_table_grants
      where grantee = 'authenticated' and table_schema = 'public' and privilege_type in ('INSERT', 'UPDATE', 'DELETE', 'TRUNCATE')`)
    expect(rows).toEqual([])
  })

  it('컬럼 단위로 고칠 수 있는 항목은 허용 목록과 정확히 같다', async () => {
    await admin()
    const rows = await q<{ table_name: string; column_name: string; privilege_type: string }>(`select table_name, column_name, privilege_type
      from information_schema.column_privileges where grantee = 'authenticated' and table_schema = 'public'
        and privilege_type in ('INSERT', 'UPDATE')`)
    expect(rows.filter((r) => r.privilege_type === 'INSERT')).toEqual([])
    const actual: Record<string, string[]> = {}
    for (const r of rows) (actual[r.table_name] ??= []).push(r.column_name)
    for (const k of Object.keys(actual)) actual[k].sort()
    expect(actual).toEqual(ALLOWED_COLUMN_UPDATES)
  })

  it('SECURITY DEFINER 함수는 모두 search_path가 고정돼 있다', async () => {
    await admin()
    const rows = await q<{ nspname: string; proname: string }>(`select n.nspname, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname in ('public', 'private') and p.prosecdef
        and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')`)
    expect(rows).toEqual([])
  })

  it('서버 전용 함수는 로그인 사용자가 실행할 수 없다', async () => {
    await admin()
    for (const fn of ['dispatch_run_reminders()', 'dispatch_claim(integer)', 'dispatch_report(uuid, boolean, text)']) {
      const r = await q<{ ok: boolean }>(`select has_function_privilege('authenticated', 'public.${fn}', 'EXECUTE') as ok`)
      expect(r[0].ok, fn).toBe(false)
    }
  })

  it('private 스키마 함수 중 로그인 사용자에게 열린 것은 RLS용 도우미뿐이다', async () => {
    await admin()
    const rows = await q<{ proname: string }>(`select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'private' and has_function_privilege('authenticated', p.oid, 'EXECUTE') order by 1`)
    expect(rows.map((r) => r.proname)).toEqual([
      'can_review_applicant', 'has_party_permission', 'is_party_member', 'is_party_owner', 'is_platform_admin',
      'party_role_of', 'shares_party_with',
    ])
  })

  it('다른 공대의 ID를 직접 지정해도 데이터가 보이지 않는다', async () => {
    await as(A)
    await q(`select public.save_announcement($1, null, '비공개 공지', '내용')`, [P1])
    await as(B)
    for (const t of ['announcements', 'schedules', 'raid_progress', 'party_templates', 'schedule_history', 'audit_logs']) {
      const rows = await q(`select * from public.${t} where party_id = $1`, [P1])
      expect(rows, t).toHaveLength(0)
    }
  })
})

describe('감사 로그 조회', () => {
  it('공대장은 닉네임과 함께 최신순으로 볼 수 있다', async () => {
    await as(A)
    const rows = await q<{ id: string; action: string; actor_nickname: string }>(`select * from public.list_audit_logs($1)`, [P1])
    expect(rows.length).toBeGreaterThan(0)
    expect(rows[0].actor_nickname).toBeTruthy()
    const ids = rows.map((r) => Number(r.id))
    expect([...ids].sort((a, b) => b - a)).toEqual(ids)
  })

  it('커서로 다음 페이지를 가져온다', async () => {
    await as(A)
    const first = await q<{ id: string }>(`select * from public.list_audit_logs($1, 2)`, [P1])
    expect(first).toHaveLength(2)
    const next = await q<{ id: string }>(`select * from public.list_audit_logs($1, 2, $2)`, [P1, first[1].id])
    expect(Number(next[0].id)).toBeLessThan(Number(first[1].id))
  })

  it('공대장이 아니면(부공대장 포함) 볼 수 없다', async () => {
    await as(D)
    await expect(q(`select * from public.list_audit_logs($1)`, [P1])).rejects.toThrow(/forbidden/)
    await as(C)
    await expect(q(`select * from public.list_audit_logs($1)`, [P1])).rejects.toThrow(/forbidden/)
    await as(B)
    await expect(q(`select * from public.list_audit_logs($1)`, [P1])).rejects.toThrow(/forbidden/)
  })
})
