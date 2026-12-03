// 문의·버그 신고: 본인만 보고, 운영자만 답한다 (PGlite)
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



let seq = 0
const FILE = (u: string, n = `a${++seq}.png`) => ({ path: `${u}/${n}`, name: n, mime: 'image/png', size: 1000 })
const create = async (user: string, o: { type?: string; title?: string; body?: string; files?: unknown[] } = {}) =>
  (await q<{ id: string }>(`select public.create_inquiry($1, $2, $3, $4::jsonb, $5::jsonb) as id`, [
    o.type ?? 'BUG', o.title ?? '저장이 안 돼요', o.body ?? '불참을 누르면 오류가 나요.',
    JSON.stringify({ url: '/parties/x', agent: 'Chrome' }), JSON.stringify(o.files ?? [FILE(user)]),
  ]))[0].id

describe('문의 쓰기와 보기', () => {
  it('로그인한 사용자는 첨부와 함께 문의를 남기고 내 목록에서 볼 수 있다', async () => {
    await as(C)
    const id = await create(C)
    const list = await q<{ id: string; status: string }>(`select * from public.list_my_inquiries()`)
    expect(list.find((x) => x.id === id)?.status).toBe('OPEN')
    const one = (await q<{ r: { inquiry: { title: string }; attachments: unknown[]; messages: unknown[] } }>(`select public.get_my_inquiry($1) as r`, [id]))[0].r
    expect(one.inquiry.title).toBe('저장이 안 돼요')
    expect(one.attachments).toHaveLength(1)
    expect(one.messages).toHaveLength(0)
  })

  it('다른 사람의 문의는 목록에도 상세에도 보이지 않는다', async () => {
    await as(C)
    const id = await create(C)
    await as(E)
    expect((await q(`select * from public.list_my_inquiries()`)).some((x) => (x as { id: string }).id === id)).toBe(false)
    await expect(q(`select public.get_my_inquiry($1)`, [id])).rejects.toThrow(/inquiry not found/)
    await expect(q(`select public.add_inquiry_message($1, '끼어들기')`, [id])).rejects.toThrow(/inquiry not found/)
  })

  it('로그인하지 않으면 쓸 수 없고, 테이블에 직접 접근할 수도 없다', async () => {
    await as(null)
    await expect(q(`select public.create_inquiry('BUG', 't', 'b', '{}'::jsonb, '[]'::jsonb)`)).rejects.toThrow(/permission denied/)
    await as(C)
    await expect(q(`select * from public.inquiries`)).rejects.toThrow(/permission denied/)
    await expect(q(`select * from public.inquiry_attachments`)).rejects.toThrow(/permission denied/)
    await expect(q(`select * from public.storage_cleanup`)).rejects.toThrow(/permission denied/)
  })

  it('입력을 검사한다: 유형, 제목, 내용, 첨부 개수, 남의 폴더 파일', async () => {
    await as(D)
    await expect(create(D, { type: 'HACK' })).rejects.toThrow(/invalid type/)
    await expect(create(D, { title: '   ' })).rejects.toThrow(/invalid title/)
    await expect(create(D, { title: 'x'.repeat(101) })).rejects.toThrow(/invalid title/)
    await expect(create(D, { body: 'x'.repeat(2001) })).rejects.toThrow(/invalid body/)
    await expect(create(D, { files: [1, 2, 3, 4].map((n) => FILE(D, `${n}.png`)) })).rejects.toThrow(/too many files/)
    await expect(create(D, { files: [FILE(E)] })).rejects.toThrow(/invalid file path/)
  })

  it('하루 5건까지만 보낼 수 있다', async () => {
    await as(B)
    for (let i = 0; i < 5; i++) await create(B, { files: [] })
    await expect(create(B, { files: [] })).rejects.toThrow(/too many inquiries/)
  })
})

describe('이어서 쓰기와 운영자 답변', () => {
  it('운영자가 답하면 알림이 가고, 사용자가 이어서 쓰면 다시 접수 상태가 된다', async () => {
    await as(E)
    const id = await create(E, { files: [] })
    await as(Z)
    await q(`select public.admin_reply_inquiry($1, '고쳤어요.', 'ANSWERED')`, [id])
    await as(E)
    const noti = await q<{ kind: string; link: string }>(`select kind, link from public.notifications where kind = 'INQUIRY_REPLY'`)
    expect(noti).toEqual([{ kind: 'INQUIRY_REPLY', link: `/inquiries/${id}` }])
    let one = (await q<{ r: { inquiry: { status: string }; messages: Array<{ is_staff: boolean; body: string }> } }>(`select public.get_my_inquiry($1) as r`, [id]))[0].r
    expect(one.inquiry.status).toBe('ANSWERED')
    expect(one.messages).toEqual([expect.objectContaining({ is_staff: true, body: '고쳤어요.' })])
    await q(`select public.add_inquiry_message($1, '아직도 안 돼요')`, [id])
    one = (await q<{ r: typeof one }>(`select public.get_my_inquiry($1) as r`, [id]))[0].r
    expect(one.inquiry.status).toBe('OPEN')
    expect(one.messages).toHaveLength(2)
  })

  it('종료된 문의에는 이어서 쓸 수 없다', async () => {
    await as(E)
    const id = await create(E, { files: [] })
    await as(Z)
    await q(`select public.admin_set_inquiry_status($1, 'CLOSED')`, [id])
    await as(E)
    await expect(q(`select public.add_inquiry_message($1, '더 있어요')`, [id])).rejects.toThrow(/inquiry closed/)
  })

  it('일반 사용자는 운영자 함수를 쓸 수 없다', async () => {
    await as(C)
    const id = await create(C, { files: [] })
    await expect(q(`select * from public.admin_list_inquiries()`)).rejects.toThrow(/forbidden/)
    await expect(q(`select public.admin_get_inquiry($1)`, [id])).rejects.toThrow(/forbidden/)
    await expect(q(`select public.admin_reply_inquiry($1, 'x', 'ANSWERED')`, [id])).rejects.toThrow(/forbidden/)
    await expect(q(`select public.admin_set_inquiry_status($1, 'CLOSED')`, [id])).rejects.toThrow(/forbidden/)
    await expect(q(`select * from public.admin_list_storage_cleanup()`)).rejects.toThrow(/forbidden/)
  })

  it('운영자는 상태별 목록과 접속 정보, 첨부를 볼 수 있다', async () => {
    await as(D)
    const id = await create(D, { type: 'SUGGESTION', title: '일정 복사' })
    await as(Z)
    const rows = await q<{ id: string; nickname: string; attachment_count: string; total_count: string }>(`select * from public.admin_list_inquiries('OPEN')`)
    const mine = rows.find((r) => r.id === id)
    expect(mine).toMatchObject({ nickname: '카벙클' })
    expect(Number(mine?.attachment_count)).toBe(1)
    const one = (await q<{ r: { inquiry: { context: { url: string } }; attachments: unknown[] } }>(`select public.admin_get_inquiry($1) as r`, [id]))[0].r
    expect(one.inquiry.context.url).toBe('/parties/x')
    expect(one.attachments).toHaveLength(1)
    await expect(q(`select public.admin_reply_inquiry($1, 'x', 'OPEN')`, [id])).rejects.toThrow(/invalid status/)
    await expect(q(`select public.admin_get_inquiry(gen_random_uuid())`)).rejects.toThrow(/inquiry not found/)
  })
})

describe('삭제와 보관', () => {
  it('탈퇴하면 문의가 함께 지워지고 첨부 파일 경로가 정리 대기열에 쌓인다', async () => {
    await as(E)
    await create(E, { files: [FILE(E, 'gone.png')] })
    await q(`select public.delete_my_account('푸른칼날')`)
    await admin()
    expect(await q(`select 1 from public.inquiries where user_id = $1`, [E])).toHaveLength(0)
    expect((await q<{ path: string }>(`select path from public.storage_cleanup`)).map((r) => r.path)).toContain(`${E}/gone.png`)
    await as(Z)
    expect((await q<{ path: string }>(`select * from public.admin_list_storage_cleanup()`)).map((r) => r.path)).toContain(`${E}/gone.png`)
    await q(`select public.admin_clear_storage_cleanup(array[$1]::text[])`, [`${E}/gone.png`])
    expect((await q<{ path: string }>(`select * from public.admin_list_storage_cleanup()`)).map((r) => r.path)).not.toContain(`${E}/gone.png`)
  })

  it('처리 후 1년이 지난 문의만 정기 정리에서 지워진다', async () => {
    await as(D)
    const old = await create(C, { files: [FILE(D, 'old.png')] })
    const fresh = await create(C, { files: [] })
    const open = await create(C, { files: [] })
    await as(Z)
    await q(`select public.admin_set_inquiry_status($1, 'CLOSED')`, [old])
    await q(`select public.admin_set_inquiry_status($1, 'CLOSED')`, [fresh])
    await admin()
    await q(`update public.inquiries set resolved_at = now() - interval '13 months' where id = $1`, [old])
    await q(`update public.inquiries set resolved_at = now() - interval '2 months' where id = $1`, [fresh])
    const r = (await q<{ r: { inquiries: number } }>(`select public.run_retention() as r`))[0].r
    expect(r.inquiries).toBe(1)
    const left = (await q<{ id: string }>(`select id from public.inquiries where id = any($1::uuid[])`, [[old, fresh, open]])).map((x) => x.id)
    expect(left.sort()).toEqual([fresh, open].sort())
    expect((await q<{ path: string }>(`select path from public.storage_cleanup`)).map((x) => x.path)).toContain(`${D}/old.png`)
  })
})
