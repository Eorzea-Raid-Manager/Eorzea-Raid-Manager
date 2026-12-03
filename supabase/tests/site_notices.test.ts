// 서비스 공지사항: 관리자만 쓰고 누구나 읽는다 (PGlite)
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



const NOTICE = (p: Record<string, unknown> = {}) => [
  null, p.category ?? 'NOTICE', p.title ?? '점검 안내', p.body ?? '내일 새벽에 점검합니다.', p.pinned ?? false, p.published ?? true,
]
const save = async (args = NOTICE()) =>
  (await q<{ id: string }>(`select public.admin_save_site_notice($1, $2, $3, $4, $5, $6) as id`, args))[0].id

describe('공지사항 쓰기', () => {
  it('관리자는 공지를 만들고 고칠 수 있다', async () => {
    await as(Z)
    const id = await save()
    expect(id).toBeTruthy()
    await q(`select public.admin_save_site_notice($1, 'UPDATE', '새 기능', '직업 아이콘이 바뀌었어요.', true, true)`, [id])
    const row = (await q<{ category: string; title: string; is_pinned: boolean }>(`select * from public.get_site_notice($1)`, [id]))[0]
    expect(row).toMatchObject({ category: 'UPDATE', title: '새 기능', is_pinned: true })
  })

  it('일반 사용자는 만들 수도, 고칠 수도, 지울 수도, 관리자 목록을 볼 수도 없다', async () => {
    await as(Z)
    const id = await save()
    await as(A)
    await expect(save()).rejects.toThrow(/forbidden/)
    await expect(q(`select public.admin_save_site_notice($1, 'NOTICE', 'x', 'y', false, true)`, [id])).rejects.toThrow(/forbidden/)
    await expect(q(`select public.admin_delete_site_notice($1)`, [id])).rejects.toThrow(/forbidden/)
    await expect(q(`select * from public.admin_list_site_notices()`)).rejects.toThrow(/forbidden/)
  })

  it('비로그인은 쓰기 함수를 실행할 수 없다', async () => {
    await as(null)
    await expect(save()).rejects.toThrow(/permission denied/)
  })

  it('입력을 검증한다: 분류, 빈 제목, 너무 긴 제목·본문', async () => {
    await as(Z)
    await expect(save(NOTICE({ category: 'HACK' }))).rejects.toThrow(/invalid category/)
    await expect(save(NOTICE({ title: '   ' }))).rejects.toThrow(/invalid title/)
    await expect(save(NOTICE({ title: '가'.repeat(101) }))).rejects.toThrow(/invalid title/)
    await expect(save(NOTICE({ body: '' }))).rejects.toThrow(/invalid body/)
    await expect(save(NOTICE({ body: '가'.repeat(5001) }))).rejects.toThrow(/invalid body/)
  })

  it('없는 공지를 고치거나 지우면 오류가 난다', async () => {
    await as(Z)
    const none = '00000000-0000-4000-8000-00000000ffff'
    await expect(q(`select public.admin_save_site_notice($1, 'NOTICE', 'x', 'y', false, true)`, [none])).rejects.toThrow(/not found/)
    await expect(q(`select public.admin_delete_site_notice($1)`, [none])).rejects.toThrow(/not found/)
  })

  it('관리자는 공지를 지울 수 있다', async () => {
    await as(Z)
    const id = await save()
    await q(`select public.admin_delete_site_notice($1)`, [id])
    expect(await q(`select * from public.get_site_notice($1)`, [id])).toHaveLength(0)
  })
})

describe('공지사항 읽기', () => {
  it('비로그인도 공개된 공지를 목록과 상세로 읽을 수 있다', async () => {
    await as(Z)
    const id = await save(NOTICE({ title: '공개 공지' }))
    await as(null)
    const list = await q<{ id: string; title: string }>(`select * from public.list_site_notices()`)
    expect(list.map((r) => r.id)).toContain(id)
    expect((await q<{ body: string }>(`select * from public.get_site_notice($1)`, [id]))[0].body).toBe('내일 새벽에 점검합니다.')
  })

  it('숨긴 공지는 일반 사용자와 비로그인에게 목록·상세 모두 보이지 않는다', async () => {
    await as(Z)
    const id = await save(NOTICE({ title: '숨긴 공지', published: false }))
    for (const u of [null, A]) {
      await as(u)
      expect((await q<{ id: string }>(`select * from public.list_site_notices(50)`)).map((r) => r.id)).not.toContain(id)
      expect(await q(`select * from public.get_site_notice($1)`, [id])).toHaveLength(0)
    }
    await as(Z)
    expect((await q<{ id: string }>(`select * from public.admin_list_site_notices()`)).map((r) => r.id)).toContain(id)
  })

  it('고정 공지가 먼저, 그다음 최신순이다', async () => {
    await admin()
    await q(`delete from public.site_notices`)
    await as(Z)
    const old = await save(NOTICE({ title: '오래된 고정', pinned: true }))
    await admin()
    await q(`update public.site_notices set created_at = now() - interval '2 days' where id = $1`, [old])
    await as(Z)
    const recent = await save(NOTICE({ title: '최근 일반' }))
    const pinnedNew = await save(NOTICE({ title: '새 고정', pinned: true }))
    await as(null)
    const ids = (await q<{ id: string }>(`select * from public.list_site_notices()`)).map((r) => r.id)
    expect(ids).toEqual([pinnedNew, old, recent])
  })

  it('목록에는 본문 앞부분만, 총 개수와 함께 준다', async () => {
    await as(Z)
    await save(NOTICE({ body: '가'.repeat(500), pinned: true }))
    await as(null)
    const rows = await q<{ excerpt: string; total_count: string }>(`select * from public.list_site_notices(1)`)
    expect(rows).toHaveLength(1)
    expect(rows[0].excerpt.length).toBe(140)
    expect(Number(rows[0].total_count)).toBeGreaterThan(1)
  })

  it('테이블을 직접 읽거나 쓸 수 없다', async () => {
    await as(Z)
    await save()
    for (const u of [null, A, Z]) {
      await as(u)
      await expect(q(`select * from public.site_notices`)).rejects.toThrow(/permission denied/)
      await expect(q(`insert into public.site_notices (title, body) values ('x', 'y')`)).rejects.toThrow(/permission denied/)
    }
  })
})
